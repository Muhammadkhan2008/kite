import { afterEach, expect, it, vi } from "vitest";

vi.mock("lib/settings", () => ({ default: { value: {} } }));
vi.mock("theme/list", () => ({ apply: vi.fn() }));
vi.mock("components/terminal/openTerminals", () => ({ default: {} }));
vi.mock("utils/color", () => ({ default: vi.fn() }));

import themes, { updateSystemTheme } from "theme/preInstalled";
import Color from "utils/color";

afterEach(() => vi.resetAllMocks());

it("recalculates dialog dimming when the System theme changes appearance", () => {
	const theme = themes.find(({ id }) => id === "system");
	const dim = vi.fn();
	Color.mockReturnValue({ dim });

	for (const [isDark, primary, dimmed] of [
		[true, "rgb(35, 41, 54)", "#151921"],
		[false, "rgb(246, 244, 240)", "#949290"],
		[true, "rgb(35, 41, 54)", "#151921"],
	]) {
		dim.mockReturnValue({ hex: { toString: () => dimmed } });
		vi.clearAllMocks();

		updateSystemTheme(isDark, false);

		expect(Color).toHaveBeenCalledExactlyOnceWith(primary);
		expect(dim).toHaveBeenCalledExactlyOnceWith(0.4);
		expect(theme.primaryColor).toBe(primary);
		expect(theme.darkenedPrimaryColor).toBe(dimmed);
	}
});
