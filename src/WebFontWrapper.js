import zlib from "node:zlib";

const GLYF = 0x676C7966;
const LOCA = 0x6C6F6361;
const HEAD = 0x68656164;
const MAXP = 0x6D617870;

function align4( length ) {
	return (length + 3) & ~3;
}

function readTables( sfnt ) {
	let tables = [];
	let numTables = sfnt.readUInt16BE(4);
	for( let j = 0; j < numTables; j++ ) {
		let record = 12 + j * 16;
		let offset = sfnt.readUInt32BE(record + 8);
		let length = sfnt.readUInt32BE(record + 12);
		tables.push({
			tag: sfnt.readUInt32BE(record),
			checksum: sfnt.readUInt32BE(record + 4),
			data: sfnt.subarray(offset, offset + length),
		});
	}
	return tables.sort((a, b) => a.tag - b.tag);
}

function getTotalSfntSize( tables ) {
	return tables.reduce((size, table) => size + align4(table.data.length), 12 + 16 * tables.length);
}

// https://www.w3.org/TR/WOFF/
export function toWoff( sfnt ) {
	let tables = readTables(sfnt).map(table => {
		let compressed = zlib.deflateSync(table.data, { level: 9 });
		return { ...table, stored: compressed.length < table.data.length ? compressed : table.data };
	});

	let directoryEnd = 44 + 20 * tables.length;
	let length = tables.reduce((size, table) => size + align4(table.stored.length), directoryEnd);
	let woff = Buffer.alloc(length);

	woff.writeUInt32BE(0x774F4646, 0);
	woff.writeUInt32BE(sfnt.readUInt32BE(0), 4);
	woff.writeUInt32BE(length, 8);
	woff.writeUInt16BE(tables.length, 12);
	woff.writeUInt32BE(getTotalSfntSize(tables), 16);
	woff.writeUInt16BE(1, 20);

	let offset = directoryEnd;
	tables.forEach((table, j) => {
		let entry = 44 + j * 20;
		woff.writeUInt32BE(table.tag, entry);
		woff.writeUInt32BE(offset, entry + 4);
		woff.writeUInt32BE(table.stored.length, entry + 8);
		woff.writeUInt32BE(table.data.length, entry + 12);
		woff.writeUInt32BE(table.checksum, entry + 16);
		table.stored.copy(woff, offset);
		offset += align4(table.stored.length);
	});

	return woff;
}

function encodeUIntBase128( value ) {
	let bytes = [value & 0x7F];
	while( (value >>>= 7) > 0 ) {
		bytes.unshift((value & 0x7F) | 0x80);
	}
	return bytes;
}

function encode255UInt16( value ) {
	if( value < 253 ) {
		return [value];
	}
	if( value < 506 ) {
		return [255, value - 253];
	}
	if( value < 762 ) {
		return [254, value - 506];
	}
	return [253, value >> 8, value & 0xFF];
}

// Same encoding as the reference encoder’s WriteTriplet; the flag’s high bit marks an off-curve point.
function writeTriplet( onCurve, dx, dy, flags, glyphs ) {
	let absX = Math.abs(dx);
	let absY = Math.abs(dy);
	let onCurveBit = onCurve ? 0 : 128;
	let xSign = dx < 0 ? 0 : 1;
	let ySign = dy < 0 ? 0 : 1;
	let xySigns = xSign + 2 * ySign;

	if( dx === 0 && absY < 1280 ) {
		flags.push(onCurveBit + ((absY & 0xF00) >> 7) + ySign);
		glyphs.push(absY & 0xFF);
	} else if( dy === 0 && absX < 1280 ) {
		flags.push(onCurveBit + 10 + ((absX & 0xF00) >> 7) + xSign);
		glyphs.push(absX & 0xFF);
	} else if( absX < 65 && absY < 65 ) {
		flags.push(onCurveBit + 20 + ((absX - 1) & 0x30) + (((absY - 1) & 0x30) >> 2) + xySigns);
		glyphs.push((((absX - 1) & 0xF) << 4) | ((absY - 1) & 0xF));
	} else if( absX < 769 && absY < 769 ) {
		flags.push(onCurveBit + 84 + 12 * (((absX - 1) & 0x300) >> 8) + (((absY - 1) & 0x300) >> 6) + xySigns);
		glyphs.push((absX - 1) & 0xFF, (absY - 1) & 0xFF);
	} else if( absX < 4096 && absY < 4096 ) {
		flags.push(onCurveBit + 120 + xySigns);
		glyphs.push(absX >> 4, ((absX & 0xF) << 4) | (absY >> 8), absY & 0xFF);
	} else {
		flags.push(onCurveBit + 124 + xySigns);
		glyphs.push(absX >> 8, absX & 0xFF, absY >> 8, absY & 0xFF);
	}
}

function readCoordinates( glyph, offset, flags, shortBit, sameOrPositiveBit ) {
	let deltas = [];
	for( let flag of flags ) {
		if( flag & shortBit ) {
			let value = glyph[offset++];
			deltas.push(flag & sameOrPositiveBit ? value : -value);
		} else if( flag & sameOrPositiveBit ) {
			deltas.push(0);
		} else {
			deltas.push(glyph.readInt16BE(offset));
			offset += 2;
		}
	}
	return { deltas, offset };
}

// https://www.w3.org/TR/WOFF2/#glyf_table_format
function transformGlyf( glyf, loca, numGlyphs, indexFormat ) {
	let getOffset = index => indexFormat ? loca.readUInt32BE(index * 4) : loca.readUInt16BE(index * 2) * 2;

	let nContourStream = Buffer.alloc(numGlyphs * 2);
	let nPointsStream = [];
	let flagStream = [];
	let glyphStream = [];
	let compositeStream = [];
	let bboxBitmap = Buffer.alloc(4 * Math.floor((numGlyphs + 31) / 32));
	let bboxStream = [];
	let instructionStream = [];
	let overlapBitmap = Buffer.alloc((numGlyphs + 7) >> 3);
	let hasOverlap = false;

	let writeBbox = (glyphId, bbox) => {
		bboxBitmap[glyphId >> 3] |= 0x80 >> (glyphId & 7);
		for( let value of bbox ) {
			bboxStream.push((value >> 8) & 0xFF, value & 0xFF);
		}
	};

	for( let glyphId = 0; glyphId < numGlyphs; glyphId++ ) {
		let start = getOffset(glyphId);
		let end = getOffset(glyphId + 1);
		if( end <= start ) {
			continue;
		}

		let glyph = glyf.subarray(start, end);
		let numberOfContours = glyph.readInt16BE(0);
		let bbox = [2, 4, 6, 8].map(offset => glyph.readInt16BE(offset));

		if( numberOfContours === 0 ) {
			continue;
		}

		nContourStream.writeInt16BE(numberOfContours, glyphId * 2);

		if( numberOfContours > 0 ) {
			let endPoints = [];
			for( let j = 0; j < numberOfContours; j++ ) {
				endPoints.push(glyph.readUInt16BE(10 + j * 2));
				nPointsStream.push(...encode255UInt16(endPoints[j] - (j ? endPoints[j - 1] : -1)));
			}

			let numPoints = endPoints.at(-1) + 1;
			let instructionLength = glyph.readUInt16BE(10 + numberOfContours * 2);
			let offset = 12 + numberOfContours * 2;
			let instructions = glyph.subarray(offset, offset + instructionLength);
			offset += instructionLength;

			let flags = [];
			while( flags.length < numPoints ) {
				let flag = glyph[offset++];
				flags.push(flag);
				if( flag & 0x08 ) {
					for( let repeat = glyph[offset++]; repeat > 0; repeat-- ) {
						flags.push(flag);
					}
				}
			}

			let x = readCoordinates(glyph, offset, flags, 0x02, 0x10);
			let y = readCoordinates(glyph, x.offset, flags, 0x04, 0x20);

			let computed = [Infinity, Infinity, -Infinity, -Infinity];
			let currentX = 0;
			let currentY = 0;
			for( let j = 0; j < numPoints; j++ ) {
				writeTriplet(flags[j] & 0x01, x.deltas[j], y.deltas[j], flagStream, glyphStream);
				currentX += x.deltas[j];
				currentY += y.deltas[j];
				computed = [Math.min(computed[0], currentX), Math.min(computed[1], currentY), Math.max(computed[2], currentX), Math.max(computed[3], currentY)];
			}

			if( numPoints === 0 || computed.some((value, j) => value !== bbox[j]) ) {
				writeBbox(glyphId, bbox);
			}

			if( flags[0] & 0x40 ) {
				overlapBitmap[glyphId >> 3] |= 0x80 >> (glyphId & 7);
				hasOverlap = true;
			}

			glyphStream.push(...encode255UInt16(instructionLength));
			instructionStream.push(instructions);
		} else {
			writeBbox(glyphId, bbox);

			let offset = 10;
			let hasInstructions = false;
			let flags;
			do {
				flags = glyph.readUInt16BE(offset);
				hasInstructions ||= !!(flags & 0x0100);
				offset += 4 + (flags & 0x0001 ? 4 : 2);
				if( flags & 0x0008 ) {
					offset += 2;
				} else if( flags & 0x0040 ) {
					offset += 4;
				} else if( flags & 0x0080 ) {
					offset += 8;
				}
			} while( flags & 0x0020 );

			compositeStream.push(...glyph.subarray(10, offset));

			if( hasInstructions ) {
				let instructionLength = glyph.readUInt16BE(offset);
				glyphStream.push(...encode255UInt16(instructionLength));
				instructionStream.push(glyph.subarray(offset + 2, offset + 2 + instructionLength));
			}
		}
	}

	let streams = [nContourStream, Buffer.from(nPointsStream), Buffer.from(flagStream), Buffer.from(glyphStream), Buffer.from(compositeStream), Buffer.concat([bboxBitmap, Buffer.from(bboxStream)]), Buffer.concat(instructionStream)];

	let header = Buffer.alloc(36);
	header.writeUInt16BE(hasOverlap ? 1 : 0, 2);
	header.writeUInt16BE(numGlyphs, 4);
	header.writeUInt16BE(indexFormat, 6);
	streams.forEach((stream, j) => header.writeUInt32BE(stream.length, 8 + j * 4));

	return Buffer.concat([header, ...streams, ...(hasOverlap ? [overlapBitmap] : [])]);
}

function getTableEntry( flags, tag, ...lengths ) {
	return [flags, ...[24, 16, 8, 0].map(shift => (tag >>> shift) & 0xFF), ...lengths.flatMap(encodeUIntBase128)];
}

// https://www.w3.org/TR/WOFF2/
export function toWoff2( sfnt ) {
	let tables = readTables(sfnt);
	let glyf = tables.find(table => table.tag === GLYF);
	let loca = tables.find(table => table.tag === LOCA);

	// Transformed loca is rebuilt from glyf, so its directory entry must directly follow glyf’s.
	if( glyf && loca ) {
		tables = tables.filter(table => table !== loca);
		tables.splice(tables.indexOf(glyf) + 1, 0, loca);
	}

	let directory = [];
	let streamData = [];
	for( let table of tables ) {
		// Every entry uses an arbitrary tag (63); transform version 0 is glyf/loca’s transform and every other table’s null transform.
		if( glyf && loca && table === glyf ) {
			let numGlyphs = tables.find(table => table.tag === MAXP).data.readUInt16BE(4);
			let indexFormat = tables.find(table => table.tag === HEAD).data.readInt16BE(50);
			let transformed = transformGlyf(glyf.data, loca.data, numGlyphs, indexFormat);
			directory.push(...getTableEntry(63, table.tag, table.data.length, transformed.length));
			streamData.push(transformed);
		} else if( glyf && loca && table === loca ) {
			directory.push(...getTableEntry(63, table.tag, table.data.length, 0));
		} else {
			directory.push(...getTableEntry(63, table.tag, table.data.length));
			streamData.push(table.data);
		}
	}

	let compressed = zlib.brotliCompressSync(Buffer.concat(streamData), {
		params: {
			[zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT,
			[zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
		},
	});

	let length = align4(48 + directory.length + compressed.length);
	let woff2 = Buffer.alloc(length);

	woff2.writeUInt32BE(0x774F4632, 0);
	woff2.writeUInt32BE(sfnt.readUInt32BE(0), 4);
	woff2.writeUInt32BE(length, 8);
	woff2.writeUInt16BE(tables.length, 12);
	woff2.writeUInt32BE(getTotalSfntSize(tables), 16);
	woff2.writeUInt32BE(compressed.length, 20);
	woff2.writeUInt16BE(1, 24);

	Buffer.from(directory).copy(woff2, 48);
	compressed.copy(woff2, 48 + directory.length);

	return woff2;
}
