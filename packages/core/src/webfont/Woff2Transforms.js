// WOFF2 glyf/loca and hmtx transforms: https://www.w3.org/TR/WOFF2/#table_tranforms
import { ByteReader, ByteWriter } from "./Sfnt.js";

// Simple glyph flags: https://learn.microsoft.com/typography/opentype/spec/glyf
const ON_CURVE_POINT = 0x01;
const X_SHORT_VECTOR = 0x02;
const Y_SHORT_VECTOR = 0x04;
const REPEAT_FLAG = 0x08;
const X_IS_SAME_OR_POSITIVE = 0x10;
const Y_IS_SAME_OR_POSITIVE = 0x20;
const OVERLAP_SIMPLE = 0x40;

// Composite glyph flags
const ARG_1_AND_2_ARE_WORDS = 0x0001;
const WE_HAVE_A_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const WE_HAVE_AN_X_AND_Y_SCALE = 0x0040;
const WE_HAVE_A_TWO_BY_TWO = 0x0080;
const WE_HAVE_INSTRUCTIONS = 0x0100;

const TRIPLET_OFF_CURVE = 0x80;
const OPTION_OVERLAP_BITMAP = 0x01;
const GLYF_HEADER_SIZE = 36;

const HMTX_NO_PROPORTIONAL_LSBS = 0x01;
const HMTX_NO_MONOSPACED_LSBS = 0x02;

function createBitmap( numGlyphs, alignment ) {
	return Buffer.alloc(Math.ceil(numGlyphs / alignment) * alignment / 8);
}

function setBit( bitmap, index ) {
	bitmap[index >> 3] |= 0x80 >> (index & 7);
}

function hasBit( bitmap, index ) {
	return !!(bitmap && bitmap[index >> 3] & (0x80 >> (index & 7)));
}

function getBbox( points ) {
	if( !points.length ) {
		return undefined;
	}

	let x = 0;
	let y = 0;
	let bbox = [Infinity, Infinity, -Infinity, -Infinity];
	for( let point of points ) {
		x += point.dx;
		y += point.dy;
		bbox = [Math.min(bbox[0], x), Math.min(bbox[1], y), Math.max(bbox[2], x), Math.max(bbox[3], y)];
	}
	return bbox;
}

function readBbox( reader ) {
	return [reader.i16(), reader.i16(), reader.i16(), reader.i16()];
}

// Returns the raw component records, which both glyf and the WOFF2 composite stream store as-is.
function readComponents( reader ) {
	let start = reader.offset;
	let hasInstructions = false;
	let flags;
	do {
		flags = reader.u16();
		hasInstructions ||= !!(flags & WE_HAVE_INSTRUCTIONS);
		reader.skip(2); // glyphIndex
		reader.skip(flags & ARG_1_AND_2_ARE_WORDS ? 4 : 2);
		if( flags & WE_HAVE_A_SCALE ) {
			reader.skip(2);
		} else if( flags & WE_HAVE_AN_X_AND_Y_SCALE ) {
			reader.skip(4);
		} else if( flags & WE_HAVE_A_TWO_BY_TWO ) {
			reader.skip(8);
		}
	} while( flags & MORE_COMPONENTS );

	return { components: reader.buffer.subarray(start, reader.offset), hasInstructions };
}

function readCoordinate( reader, flag, shortBit, sameOrPositiveBit ) {
	if( flag & shortBit ) {
		let value = reader.u8();
		return flag & sameOrPositiveBit ? value : -value;
	}
	return flag & sameOrPositiveBit ? 0 : reader.i16();
}

function writeCoordinate( writer, delta, shortBit, sameOrPositiveBit ) {
	if( delta === 0 ) {
		return sameOrPositiveBit;
	}
	if( Math.abs(delta) < 256 ) {
		writer.u8(Math.abs(delta));
		return shortBit | (delta > 0 ? sameOrPositiveBit : 0);
	}
	writer.i16(delta);
	return 0;
}

// Parses one glyf entry into contours, points (as deltas) and instructions, or composite components.
function readGlyph( data ) {
	let reader = new ByteReader(data);
	let numberOfContours = reader.i16();
	let bbox = readBbox(reader);

	if( numberOfContours < 0 ) {
		let { components, hasInstructions } = readComponents(reader);
		let instructions = hasInstructions ? reader.bytes(reader.u16()) : undefined;
		return { numberOfContours, bbox, components, instructions };
	}

	let endPoints = Array.from({ length: numberOfContours }, () => reader.u16());
	let instructions = reader.bytes(reader.u16());
	let numPoints = numberOfContours ? endPoints.at(-1) + 1 : 0;

	let flags = [];
	while( flags.length < numPoints ) {
		let flag = reader.u8();
		let repeat = flag & REPEAT_FLAG ? reader.u8() : 0;
		for( let j = 0; j <= repeat; j++ ) {
			flags.push(flag);
		}
	}

	let dxs = flags.map(flag => readCoordinate(reader, flag, X_SHORT_VECTOR, X_IS_SAME_OR_POSITIVE));
	let dys = flags.map(flag => readCoordinate(reader, flag, Y_SHORT_VECTOR, Y_IS_SAME_OR_POSITIVE));
	let points = flags.map((flag, j) => ({ dx: dxs[j], dy: dys[j], onCurve: !!(flag & ON_CURVE_POINT) }));

	return { numberOfContours, bbox, endPoints, instructions, points, overlap: !!(flags[0] & OVERLAP_SIMPLE) };
}

// Inverse of readGlyph, without flag repeats.
function writeGlyph( glyph ) {
	let writer = new ByteWriter().i16(glyph.numberOfContours);
	glyph.bbox.forEach(value => writer.i16(value));

	if( glyph.numberOfContours < 0 ) {
		writer.bytes(glyph.components);
		if( glyph.instructions ) {
			writer.u16(glyph.instructions.length).bytes(glyph.instructions);
		}
		return writer.toBuffer();
	}

	glyph.endPoints.forEach(value => writer.u16(value));
	writer.u16(glyph.instructions.length).bytes(glyph.instructions);

	let xs = new ByteWriter();
	let ys = new ByteWriter();
	glyph.points.forEach(({ dx, dy, onCurve }, j) => {
		let flag = (onCurve ? ON_CURVE_POINT : 0) | (j === 0 && glyph.overlap ? OVERLAP_SIMPLE : 0);
		flag |= writeCoordinate(xs, dx, X_SHORT_VECTOR, X_IS_SAME_OR_POSITIVE);
		flag |= writeCoordinate(ys, dy, Y_SHORT_VECTOR, Y_IS_SAME_OR_POSITIVE);
		writer.u8(flag);
	});

	return writer.bytes(xs.toBuffer()).bytes(ys.toBuffer()).toBuffer();
}

// https://www.w3.org/TR/WOFF2/#triplet_decoding (the encoder side matches the reference WriteTriplet).
function writeTriplet( flagStream, glyphStream, { dx, dy, onCurve } ) {
	let absX = Math.abs(dx);
	let absY = Math.abs(dy);
	let onCurveBit = onCurve ? 0 : TRIPLET_OFF_CURVE;
	let xSign = dx < 0 ? 0 : 1;
	let ySign = dy < 0 ? 0 : 1;
	let xySigns = xSign + 2 * ySign;

	if( dx === 0 && absY < 1280 ) {
		flagStream.u8(onCurveBit + ((absY & 0xF00) >> 7) + ySign);
		glyphStream.u8(absY & 0xFF);
	} else if( dy === 0 && absX < 1280 ) {
		flagStream.u8(onCurveBit + 10 + ((absX & 0xF00) >> 7) + xSign);
		glyphStream.u8(absX & 0xFF);
	} else if( absX < 65 && absY < 65 ) {
		flagStream.u8(onCurveBit + 20 + ((absX - 1) & 0x30) + (((absY - 1) & 0x30) >> 2) + xySigns);
		glyphStream.u8((((absX - 1) & 0xF) << 4) | ((absY - 1) & 0xF));
	} else if( absX < 769 && absY < 769 ) {
		flagStream.u8(onCurveBit + 84 + 12 * (((absX - 1) & 0x300) >> 8) + (((absY - 1) & 0x300) >> 6) + xySigns);
		glyphStream.u8((absX - 1) & 0xFF).u8((absY - 1) & 0xFF);
	} else if( absX < 4096 && absY < 4096 ) {
		flagStream.u8(onCurveBit + 120 + xySigns);
		glyphStream.u8(absX >> 4).u8(((absX & 0xF) << 4) | (absY >> 8)).u8(absY & 0xFF);
	} else {
		flagStream.u8(onCurveBit + 124 + xySigns);
		glyphStream.u16(absX).u16(absY);
	}
}

function readTriplet( flag, glyphStream ) {
	let onCurve = !(flag & TRIPLET_OFF_CURVE);
	flag &= 0x7F;
	let withSign = (bits, value) => bits & 1 ? value : -value;

	if( flag < 10 ) {
		return { onCurve, dx: 0, dy: withSign(flag, ((flag & 14) << 7) + glyphStream.u8()) };
	}
	if( flag < 20 ) {
		return { onCurve, dx: withSign(flag, (((flag - 10) & 14) << 7) + glyphStream.u8()), dy: 0 };
	}
	if( flag < 84 ) {
		let b0 = flag - 20;
		let b1 = glyphStream.u8();
		return { onCurve, dx: withSign(flag, 1 + (b0 & 0x30) + (b1 >> 4)), dy: withSign(flag >> 1, 1 + ((b0 & 0x0C) << 2) + (b1 & 0x0F)) };
	}
	if( flag < 120 ) {
		let b0 = flag - 84;
		let dx = withSign(flag, 1 + (Math.floor(b0 / 12) << 8) + glyphStream.u8());
		let dy = withSign(flag >> 1, 1 + (((b0 % 12) >> 2) << 8) + glyphStream.u8());
		return { onCurve, dx, dy };
	}
	if( flag < 124 ) {
		let b1 = glyphStream.u8();
		let b2 = glyphStream.u8();
		let b3 = glyphStream.u8();
		return { onCurve, dx: withSign(flag, (b1 << 4) + (b2 >> 4)), dy: withSign(flag >> 1, ((b2 & 0x0F) << 8) + b3) };
	}
	let dx = withSign(flag, glyphStream.u16());
	let dy = withSign(flag >> 1, glyphStream.u16());
	return { onCurve, dx, dy };
}

// https://www.w3.org/TR/WOFF2/#glyf_table_format
export function transformGlyf( glyf, loca, numGlyphs, indexFormat ) {
	let getLocaOffset = index => indexFormat ? loca.readUInt32BE(index * 4) : loca.readUInt16BE(index * 2) * 2;

	let nContourStream = new ByteWriter();
	let nPointsStream = new ByteWriter();
	let flagStream = new ByteWriter();
	let glyphStream = new ByteWriter();
	let compositeStream = new ByteWriter();
	let bboxStream = new ByteWriter();
	let instructionStream = new ByteWriter();
	let bboxBitmap = createBitmap(numGlyphs, 32);
	let overlapBitmap = createBitmap(numGlyphs, 8);
	let hasOverlap = false;

	let writeBbox = (glyphId, bbox) => {
		setBit(bboxBitmap, glyphId);
		bbox.forEach(value => bboxStream.i16(value));
	};

	for( let glyphId = 0; glyphId < numGlyphs; glyphId++ ) {
		let data = glyf.subarray(getLocaOffset(glyphId), getLocaOffset(glyphId + 1));
		let glyph = data.length ? readGlyph(data) : undefined;

		// Glyphs without contours are stored as empty.
		if( !glyph?.numberOfContours ) {
			nContourStream.i16(0);
			continue;
		}

		nContourStream.i16(glyph.numberOfContours);

		if( glyph.numberOfContours > 0 ) {
			glyph.endPoints.forEach((endPoint, j) => nPointsStream.u255(endPoint - (j ? glyph.endPoints[j - 1] : -1)));
			glyph.points.forEach(point => writeTriplet(flagStream, glyphStream, point));

			// A bounding box that matches the points is recomputed by the decoder.
			let computed = getBbox(glyph.points);
			if( !computed || computed.some((value, j) => value !== glyph.bbox[j]) ) {
				writeBbox(glyphId, glyph.bbox);
			}

			if( glyph.overlap ) {
				setBit(overlapBitmap, glyphId);
				hasOverlap = true;
			}

			glyphStream.u255(glyph.instructions.length);
			instructionStream.bytes(glyph.instructions);
		} else {
			writeBbox(glyphId, glyph.bbox);
			compositeStream.bytes(glyph.components);

			if( glyph.instructions ) {
				glyphStream.u255(glyph.instructions.length);
				instructionStream.bytes(glyph.instructions);
			}
		}
	}

	let streams = [
		nContourStream.toBuffer(),
		nPointsStream.toBuffer(),
		flagStream.toBuffer(),
		glyphStream.toBuffer(),
		compositeStream.toBuffer(),
		Buffer.concat([bboxBitmap, bboxStream.toBuffer()]),
		instructionStream.toBuffer(),
	];

	let header = new ByteWriter()
		.u16(0) // reserved
		.u16(hasOverlap ? OPTION_OVERLAP_BITMAP : 0)
		.u16(numGlyphs)
		.u16(indexFormat);
	streams.forEach(stream => header.u32(stream.length));

	return Buffer.concat([header.toBuffer(), ...streams, ...(hasOverlap ? [overlapBitmap] : [])]);
}

// Inverse of transformGlyf; also returns each glyph’s xMin for the hmtx transform.
export function reconstructGlyf( data ) {
	let header = new ByteReader(data);
	header.skip(2); // reserved
	let optionFlags = header.u16();
	let numGlyphs = header.u16();
	let indexFormat = header.u16();
	let sizes = Array.from({ length: 7 }, () => header.u32());

	let offset = GLYF_HEADER_SIZE;
	let [nContourStream, nPointsStream, flagStream, glyphStream, compositeStream, bboxStream, instructionStream] = sizes.map(size => new ByteReader(data.subarray(offset, offset += size)));
	let overlapBitmap = optionFlags & OPTION_OVERLAP_BITMAP ? data.subarray(offset) : undefined;
	let bboxBitmap = bboxStream.bytes(createBitmap(numGlyphs, 32).length);

	let glyphs = [];
	let locaOffsets = [0];
	let xMins = [];
	let padding = indexFormat ? 4 : 2;

	for( let glyphId = 0; glyphId < numGlyphs; glyphId++ ) {
		let numberOfContours = nContourStream.i16();
		let glyph;

		if( numberOfContours > 0 ) {
			let endPoints = [];
			for( let j = 0; j < numberOfContours; j++ ) {
				endPoints.push((endPoints.at(-1) ?? -1) + nPointsStream.u255());
			}

			let points = Array.from({ length: endPoints.at(-1) + 1 }, () => readTriplet(flagStream.u8(), glyphStream));
			let instructions = instructionStream.bytes(glyphStream.u255());
			let bbox = hasBit(bboxBitmap, glyphId) ? readBbox(bboxStream) : getBbox(points) ?? [0, 0, 0, 0];
			glyph = { numberOfContours, bbox, endPoints, instructions, points, overlap: hasBit(overlapBitmap, glyphId) };
		} else if( numberOfContours < 0 ) {
			let bbox = readBbox(bboxStream);
			let { components, hasInstructions } = readComponents(compositeStream);
			let instructions = hasInstructions ? instructionStream.bytes(glyphStream.u255()) : undefined;
			glyph = { numberOfContours, bbox, components, instructions };
		}

		let encoded = glyph ? writeGlyph(glyph) : Buffer.alloc(0);
		let padded = Buffer.alloc(Math.ceil(encoded.length / padding) * padding);
		encoded.copy(padded);

		glyphs.push(padded);
		locaOffsets.push(locaOffsets.at(-1) + padded.length);
		xMins.push(glyph?.bbox[0] ?? 0);
	}

	let loca = new ByteWriter();
	locaOffsets.forEach(value => indexFormat ? loca.u32(value) : loca.u16(value / 2));

	return { glyf: Buffer.concat(glyphs), loca: loca.toBuffer(), indexFormat, xMins };
}

// https://www.w3.org/TR/WOFF2/#hmtx_table_format
export function reconstructHmtx( data, numberOfHMetrics, xMins ) {
	let reader = new ByteReader(data);
	let flags = reader.u8();
	let advanceWidths = Array.from({ length: numberOfHMetrics }, () => reader.u16());
	let proportionalLsbs = Array.from({ length: numberOfHMetrics }, (_, j) => flags & HMTX_NO_PROPORTIONAL_LSBS ? xMins[j] : reader.i16());
	let monospacedLsbs = Array.from({ length: xMins.length - numberOfHMetrics }, (_, j) => flags & HMTX_NO_MONOSPACED_LSBS ? xMins[numberOfHMetrics + j] : reader.i16());

	let hmtx = new ByteWriter();
	advanceWidths.forEach((width, j) => hmtx.u16(width).i16(proportionalLsbs[j]));
	monospacedLsbs.forEach(value => hmtx.i16(value));
	return hmtx.toBuffer();
}
