// https://www.w3.org/TR/WOFF2/
import zlib from "node:zlib";
import { ByteReader, ByteWriter, TAGS, align4, buildSfnt, getTotalSfntSize, readTables, tag } from "./Sfnt.js";
import { reconstructGlyf, reconstructHmtx, transformGlyf } from "./Woff2Transforms.js";

export const WOFF2_SIGNATURE = "wOF2";

const HEADER_SIZE = 48;
const COLLECTION_FLAVOR = tag("ttcf");

// Table directory flags: the low 6 bits index KNOWN_TAGS (63 means a 4-byte tag follows), the top 2 bits are the transform version.
const ARBITRARY_TAG = 63;
const KNOWN_TAGS = "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
	.split(" ")
	.map(name => tag(name.replace("_", " ")));

// Transform version 0 means “transformed” for glyf/loca but “not transformed” for every other table.
function isTransformed( tag, version ) {
	return tag === TAGS.glyf || tag === TAGS.loca ? version === 0 : version !== 0;
}

export function toWoff2( sfnt ) {
	let { flavor, tables } = readTables(sfnt);
	let glyf = tables.find(table => table.tag === TAGS.glyf);
	let loca = tables.find(table => table.tag === TAGS.loca);
	let transformGlyfLoca = glyf && loca;

	// The transformed loca is rebuilt from glyf, so its directory entry must directly follow glyf’s.
	if( transformGlyfLoca ) {
		tables = tables.filter(table => table !== loca);
		tables.splice(tables.indexOf(glyf) + 1, 0, loca);
	}

	let directory = new ByteWriter();
	let stream = new ByteWriter();
	for( let table of tables ) {
		// Every entry uses transform version 0 (glyf/loca transformed, everything else as-is).
		directory.u8(ARBITRARY_TAG).u32(table.tag).base128(table.data.length);

		if( transformGlyfLoca && table === glyf ) {
			let numGlyphs = tables.find(table => table.tag === TAGS.maxp).data.readUInt16BE(4);
			let indexFormat = tables.find(table => table.tag === TAGS.head).data.readInt16BE(50);
			let transformed = transformGlyf(glyf.data, loca.data, numGlyphs, indexFormat);
			directory.base128(transformed.length);
			stream.bytes(transformed);
		} else if( transformGlyfLoca && table === loca ) {
			directory.base128(0);
		} else {
			stream.bytes(table.data);
		}
	}

	let compressed = zlib.brotliCompressSync(stream.toBuffer(), {
		params: {
			[zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT,
			[zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
		},
	});

	let header = new ByteWriter()
		.bytes(Buffer.from(WOFF2_SIGNATURE, "latin1"))
		.u32(flavor)
		.u32(align4(HEADER_SIZE + directory.length + compressed.length))
		.u16(tables.length)
		.u16(0) // reserved
		.u32(getTotalSfntSize(tables))
		.u32(compressed.length)
		.u16(1).u16(0) // font version
		.u32(0).u32(0).u32(0) // no metadata
		.u32(0).u32(0); // no private data

	return new ByteWriter().bytes(header.toBuffer()).bytes(directory.toBuffer()).bytes(compressed).pad4().toBuffer();
}

export function fromWoff2( woff2 ) {
	let reader = new ByteReader(woff2);
	reader.skip(4); // signature
	let flavor = reader.u32();
	reader.skip(4); // length
	let numTables = reader.u16();
	reader.skip(6); // reserved, totalSfntSize
	let compressedLength = reader.u32();
	reader.skip(24); // font version, metadata, private data

	if( flavor === COLLECTION_FLAVOR ) {
		throw new Error("WOFF2 font collections aren’t supported.");
	}

	let entries = [];
	for( let j = 0; j < numTables; j++ ) {
		let flags = reader.u8();
		let tag = (flags & 63) === ARBITRARY_TAG ? reader.u32() : KNOWN_TAGS[flags & 63];
		let transformed = isTransformed(tag, flags >> 6);
		let origLength = reader.base128();
		entries.push({ tag, transformed, length: transformed ? reader.base128() : origLength });
	}

	let stream = new ByteReader(zlib.brotliDecompressSync(reader.bytes(compressedLength)));
	let tables = new Map(entries.map(entry => [entry.tag, { ...entry, data: stream.bytes(entry.length) }]));

	let glyf = tables.get(TAGS.glyf);
	if( glyf?.transformed ) {
		let reconstructed = reconstructGlyf(glyf.data);
		glyf.data = reconstructed.glyf;
		tables.get(TAGS.loca).data = reconstructed.loca;

		let head = tables.get(TAGS.head);
		head.data = Buffer.from(head.data);
		head.data.writeInt16BE(reconstructed.indexFormat, 50);

		let hmtx = tables.get(TAGS.hmtx);
		if( hmtx?.transformed ) {
			hmtx.data = reconstructHmtx(hmtx.data, tables.get(TAGS.hhea).data.readUInt16BE(34), reconstructed.xMins);
			hmtx.transformed = false;
		}
		glyf.transformed = false;
		tables.get(TAGS.loca).transformed = false;
	}

	if( [...tables.values()].some(table => table.transformed) ) {
		throw new Error("Unsupported WOFF2 table transform.");
	}

	return buildSfnt(flavor, [...tables.values()]);
}
