import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["test/*.js"],
		testTimeout: 10000,
		env: {
			GLYPHHANGER_PORT_POOL_SIZE: "20",
		},
	},
});
