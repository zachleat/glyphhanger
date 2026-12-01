// Shared TTF/OTF (sfnt) helpers for the WOFF and WOFF2 encoders and decoders.

export function tag( name ) {
	return Buffer.from(name, "latin1").readUInt32BE(0);
}

export const TAGS = {
	glyf: tag("glyf"),
	head: tag("head"),
	hhea: tag("hhea"),
	hmtx: tag("hmtx"),
	loca: tag("loca"),
	maxp: tag("maxp"),
};

const HEADER_SIZE = 12;
const TABLE_RECORD_SIZE = 16;

export function align4( length ) {
	return (length + 3) & ~3;
}

export function readTables( sfnt ) {
	let tables = [];
	let reader = new ByteReader(sfnt);
	let flavor = reader.u32();
	let numTables = reader.u16();
	reader.skip(6);

	for( let j = 0; j < numTables; j++ ) {
		let tag = reader.u32();
		let checksum = reader.u32();
		let offset = reader.u32();
		let length = reader.u32();
		tables.push({ tag, checksum, data: sfnt.subarray(offset, offset + length) });
	}

	return { flavor, tables: tables.sort((a, b) => a.tag - b.tag) };
}

export function getTotalSfntSize( tables ) {
	return tables.reduce((size, table) => size + align4(table.data.length), HEADER_SIZE + TABLE_RECORD_SIZE * tables.length);
}

function getChecksum( data ) {
	let padded = Buffer.alloc(align4(data.length));
	data.copy(padded);

	let sum = 0;
	for( let offset = 0; offset < padded.length; offset += 4 ) {
		sum = (sum + padded.readUInt32BE(offset)) >>> 0;
	}
	return sum;
}

export function buildSfnt( flavor, tables ) {
	tables = tables.toSorted((a, b) => a.tag - b.tag);

	let entrySelector = Math.floor(Math.log2(tables.length));
	let searchRange = 2 ** entrySelector * TABLE_RECORD_SIZE;
	let header = new ByteWriter()
		.u32(flavor)
		.u16(tables.length)
		.u16(searchRange)
		.u16(entrySelector)
		.u16(tables.length * TABLE_RECORD_SIZE - searchRange);

	let body = new ByteWriter();
	let offset = HEADER_SIZE + TABLE_RECORD_SIZE * tables.length;
	for( let table of tables ) {
		header.u32(table.tag).u32(getChecksum(table.data)).u32(offset + body.length).u32(table.data.length);
		body.bytes(table.data).pad4();
	}

	return Buffer.concat([header.toBuffer(), body.toBuffer()]);
}

export class ByteReader {
	constructor( buffer ) {
		this.buffer = buffer;
		this.offset = 0;
	}

	skip( length ) {
		this.offset += length;
	}

	u8() {
		return this.buffer[this.offset++];
	}

	u16() {
		this.offset += 2;
		return this.buffer.readUInt16BE(this.offset - 2);
	}

	i16() {
		this.offset += 2;
		return this.buffer.readInt16BE(this.offset - 2);
	}

	u32() {
		this.offset += 4;
		return this.buffer.readUInt32BE(this.offset - 4);
	}

	bytes( length ) {
		return this.buffer.subarray(this.offset, this.offset += length);
	}

	// https://www.w3.org/TR/WOFF2/#DataTypes
	u255() {
		let code = this.u8();
		if( code === 253 ) {
			return this.u16();
		}
		if( code === 254 ) {
			return this.u8() + 506;
		}
		if( code === 255 ) {
			return this.u8() + 253;
		}
		return code;
	}

	base128() {
		let value = 0;
		let byte;
		do {
			byte = this.u8();
			value = value * 128 + (byte & 0x7F);
		} while( byte & 0x80 );
		return value;
	}
}

// Small values collect in a plain array, so encoding many single bytes stays cheap.
export class ByteWriter {
	constructor() {
		this.chunks = [];
		this.pending = [];
		this.length = 0;
	}

	flush() {
		if( this.pending.length ) {
			this.chunks.push(Buffer.from(this.pending));
			this.pending = [];
		}
	}

	bytes( data ) {
		this.flush();
		this.chunks.push(data);
		this.length += data.length;
		return this;
	}

	u8( value ) {
		this.pending.push(value & 0xFF);
		this.length++;
		return this;
	}

	u16( value ) {
		return this.u8(value >> 8).u8(value);
	}

	i16( value ) {
		return this.u16(value);
	}

	u32( value ) {
		return this.u16(value >>> 16).u16(value);
	}

	pad4() {
		return this.bytes(Buffer.alloc(align4(this.length) - this.length));
	}

	// https://www.w3.org/TR/WOFF2/#DataTypes
	u255( value ) {
		if( value < 253 ) {
			return this.u8(value);
		}
		if( value < 506 ) {
			return this.u8(255).u8(value - 253);
		}
		if( value < 762 ) {
			return this.u8(254).u8(value - 506);
		}
		return this.u8(253).u16(value);
	}

	base128( value ) {
		let bytes = [value & 0x7F];
		while( (value >>>= 7) > 0 ) {
			bytes.unshift((value & 0x7F) | 0x80);
		}
		bytes.forEach(byte => this.u8(byte));
		return this;
	}

	toBuffer() {
		this.flush();
		return Buffer.concat(this.chunks);
	}
}

// Returns variable font axes from fvar as { tag, min, default, max }, or an empty array.
export function readVariationAxes( sfnt ) {
	let fvar = readTables(sfnt).tables.find(table => table.tag === tag("fvar"))?.data;
	if( !fvar ) {
		return [];
	}

	let reader = new ByteReader(fvar);
	reader.skip(4); // version
	let axesOffset = reader.u16();
	reader.skip(2); // reserved
	let axisCount = reader.u16();
	let axisSize = reader.u16();

	return Array.from({ length: axisCount }, (_, j) => {
		let axis = new ByteReader(fvar.subarray(axesOffset + j * axisSize));
		let axisTag = axis.bytes(4).toString("latin1");
		let [min, defaultValue, max] = [axis.u32(), axis.u32(), axis.u32()].map(value => (value | 0) / 65536);
		return { tag: axisTag, min, default: defaultValue, max };
	});
}
