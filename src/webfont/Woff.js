// https://www.w3.org/TR/WOFF/
import zlib from "node:zlib";
import { ByteReader, ByteWriter, buildSfnt, getTotalSfntSize, readTables } from "./Sfnt.js";

export const WOFF_SIGNATURE = "wOFF";

const HEADER_SIZE = 44;
const TABLE_ENTRY_SIZE = 20;

export function toWoff( sfnt ) {
	let { flavor, tables } = readTables(sfnt);

	let directory = new ByteWriter();
	let body = new ByteWriter();
	let offset = HEADER_SIZE + TABLE_ENTRY_SIZE * tables.length;

	for( let table of tables ) {
		let compressed = zlib.deflateSync(table.data, { level: 9 });
		let stored = compressed.length < table.data.length ? compressed : table.data;

		directory.u32(table.tag).u32(offset + body.length).u32(stored.length).u32(table.data.length).u32(table.checksum);
		body.bytes(stored).pad4();
	}

	let header = new ByteWriter()
		.bytes(Buffer.from(WOFF_SIGNATURE, "latin1"))
		.u32(flavor)
		.u32(offset + body.length)
		.u16(tables.length)
		.u16(0) // reserved
		.u32(getTotalSfntSize(tables))
		.u16(1).u16(0) // font version
		.u32(0).u32(0).u32(0) // no metadata
		.u32(0).u32(0); // no private data

	return Buffer.concat([header.toBuffer(), directory.toBuffer(), body.toBuffer()]);
}

export function fromWoff( woff ) {
	let header = new ByteReader(woff);
	header.skip(4);
	let flavor = header.u32();
	header.skip(4);
	let numTables = header.u16();

	let directory = new ByteReader(woff.subarray(HEADER_SIZE));
	let tables = [];
	for( let j = 0; j < numTables; j++ ) {
		let tag = directory.u32();
		let offset = directory.u32();
		let compLength = directory.u32();
		let origLength = directory.u32();
		directory.skip(4); // checksum

		let stored = woff.subarray(offset, offset + compLength);
		tables.push({ tag, data: compLength < origLength ? zlib.inflateSync(stored) : stored });
	}

	return buildSfnt(flavor, tables);
}
