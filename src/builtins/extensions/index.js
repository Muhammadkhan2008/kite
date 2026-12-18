import { aiAssistant, aiCodeActions } from "./ai";
import {
	base64Tools,
	hashGenerator,
	htmlEntities,
	jsonTools,
	urlTools,
} from "./encoders";
import {
	colorTools,
	loremIpsum,
	passwordGenerator,
	timestampTools,
	uuidGenerator,
} from "./generators";
import { bookmarks, markdownToc, regexTools, todoTree } from "./navigation";
import { scratchpad } from "./scratchpad";
import { snippetLibrary } from "./snippets";
import { alpinePackages, gitQuick, projectRunner } from "./terminalTools";
import { caseConverter, lineTools, sortLines, wordCount } from "./text";

/** Extensions bundled with the app and enabled by default. */
export default [
	aiAssistant,
	aiCodeActions,
	alpinePackages,
	projectRunner,
	gitQuick,
	snippetLibrary,
	scratchpad,
	todoTree,
	bookmarks,
	markdownToc,
	regexTools,
	caseConverter,
	sortLines,
	lineTools,
	wordCount,
	jsonTools,
	base64Tools,
	urlTools,
	htmlEntities,
	hashGenerator,
	uuidGenerator,
	loremIpsum,
	passwordGenerator,
	timestampTools,
	colorTools,
];
