export function Format( formatsString ) {
	this.setFormats( formatsString || "woff2" );
}

Format.prototype.setFormats = function( formatsString ) {
	var lookup = {};
	formatsString.split( "," ).forEach(function( format ) {
		lookup[ format.trim().toLowerCase() ] = true;
	})
	this.formats = lookup;
};
Format.prototype.hasFormat = function( format ) {
	return this.formats[ format ] === true;
};
