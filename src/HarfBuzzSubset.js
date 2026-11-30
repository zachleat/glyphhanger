import fs from "node:fs";
import { createRequire } from "node:module";
import { tag } from "./webfont/Sfnt.js";

const HB_MEMORY_MODE_WRITABLE = 2;
const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;

let exports;

function getExports() {
	if( !exports ) {
		let wasmPath = createRequire(import.meta.url).resolve("harfbuzzjs/dist/harfbuzz-subset.wasm");
		let instance = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(wasmPath)));
		exports = instance.exports;
		exports._initialize();
	}
	return exports;
}

// Accepts the `U+20-7E,U+A0` strings that characterset’s toHexRangeString produces.
function* getCodePoints(unicodes) {
	for( let range of unicodes.split(",") ) {
		let [start, end = start] = range.trim().replace(/^U\+/i, "").split("-").map(hex => parseInt(hex, 16));
		for( let codePoint = start; codePoint <= end; codePoint++ ) {
			yield codePoint;
		}
	}
}

// Runs one hb_subset pass; configure sets up the subset input.
function runSubset( fontBuffer, configure ) {
	let hb = getExports();

	let fontPointer = hb.malloc(fontBuffer.byteLength);
	new Uint8Array(hb.memory.buffer, fontPointer, fontBuffer.byteLength).set(fontBuffer);
	let blob = hb.hb_blob_create(fontPointer, fontBuffer.byteLength, HB_MEMORY_MODE_WRITABLE, 0, 0);
	let face = hb.hb_face_create(blob, 0);
	hb.hb_blob_destroy(blob);

	let input = hb.hb_subset_input_create_or_fail();
	let subsetFace;
	try {
		configure(hb, input, face);
		subsetFace = hb.hb_subset_or_fail(face, input);
	} finally {
		hb.hb_subset_input_destroy(input);
	}

	try {
		if( !subsetFace ) {
			throw new Error("HarfBuzz failed to subset the font.");
		}

		let resultBlob = hb.hb_face_reference_blob(subsetFace);
		let dataPointer = hb.hb_blob_get_data(resultBlob, 0);
		let length = hb.hb_blob_get_length(resultBlob);
		let sfnt = Buffer.from(new Uint8Array(hb.memory.buffer, dataPointer, length));
		hb.hb_blob_destroy(resultBlob);
		return sfnt;
	} finally {
		if( subsetFace ) {
			hb.hb_face_destroy(subsetFace);
		}
		hb.hb_face_destroy(face);
		hb.free(fontPointer);
	}
}

export function subsetWithHarfBuzz( fontBuffer, unicodes ) {
	return runSubset(fontBuffer, (hb, input) => {
		let unicodeSet = hb.hb_subset_input_unicode_set(input);
		for( let codePoint of getCodePoints(unicodes || "") ) {
			hb.hb_set_add(unicodeSet, codePoint);
		}

		// Matches pyftsubset’s `--layout-features=*`.
		let featureSet = hb.hb_subset_input_set(input, HB_SUBSET_SETS_LAYOUT_FEATURE_TAG);
		hb.hb_set_clear(featureSet);
		hb.hb_set_invert(featureSet);
	});
}

// Keeps every glyph and table and removes the given variation axes, fixed at their defaults.
export function pinAxesWithHarfBuzz( fontBuffer, axisTags ) {
	return runSubset(fontBuffer, (hb, input, face) => {
		hb.hb_subset_input_keep_everything(input);
		for( let axisTag of axisTags ) {
			if( !hb.hb_subset_input_pin_axis_to_default(input, face, tag(axisTag)) ) {
				throw new Error(`HarfBuzz couldn’t remove the ${axisTag} axis.`);
			}
		}
	});
}
