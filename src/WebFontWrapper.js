import zlib from "node:zlib";

const GLYF = 0x676C7966;
const LOCA = 0x6C6F6361;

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

// https://www.w3.org/TR/WOFF2/ using null transforms only, since glyf/loca transforms need a full glyph encoder.
export function toWoff2( sfnt ) {
	let tables = readTables(sfnt);

	let directory = [];
	for( let table of tables ) {
		// Arbitrary tag (63) everywhere; transform version 3 is the null transform for glyf/loca, 0 for everything else.
		let transformVersion = table.tag === GLYF || table.tag === LOCA ? 3 : 0;
		directory.push(transformVersion << 6 | 63, ...[24, 16, 8, 0].map(shift => (table.tag >>> shift) & 0xFF), ...encodeUIntBase128(table.data.length));
	}

	let compressed = zlib.brotliCompressSync(Buffer.concat(tables.map(table => table.data)), {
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
