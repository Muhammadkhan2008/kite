import frontMatter from "../../frontMatter";
import { wordsOf } from "../fitting";
import accessibility from "./accessibility.md?raw";
import androidApp from "./android-app.md?raw";
import backendApi from "./backend-api.md?raw";
import browserGame from "./browser-game.md?raw";
import browserTest from "./browser-test.md?raw";
import connectApi from "./connect-api.md?raw";
import dataAnalysis from "./data-analysis.md?raw";
import databaseDesign from "./database-design.md?raw";
import debug from "./debug.md?raw";
import deployToVm from "./deploy-to-vm.md?raw";
import discordBot from "./discord-bot.md?raw";
import dockerApp from "./docker-app.md?raw";
import fullStackApp from "./full-stack-app.md?raw";
import gitHelper from "./git-helper.md?raw";
import landingPage from "./landing-page.md?raw";
import loginSystem from "./login-system.md?raw";
import pythonTool from "./python-tool.md?raw";
import refactor from "./refactor.md?raw";
import securityCheck from "./security-check.md?raw";
import seo from "./seo.md?raw";
import speedUp from "./speed-up.md?raw";
import telegramBot from "./telegram-bot.md?raw";
import translateApp from "./translate-app.md?raw";
import updatePackages from "./update-packages.md?raw";
import vmCare from "./vm-care.md?raw";
import webScraper from "./web-scraper.md?raw";
import website from "./website.md?raw";
import writeDocs from "./write-docs.md?raw";
import writeTests from "./write-tests.md?raw";

/** Kite's own skills. @type {import("../index").Skill[]} */
export default [
	website,
	landingPage,
	fullStackApp,
	backendApi,
	databaseDesign,
	deployToVm,
	dockerApp,
	androidApp,
	debug,
	securityCheck,
	speedUp,
	accessibility,
	seo,
	writeTests,
	refactor,
	gitHelper,
	writeDocs,
	loginSystem,
	connectApi,
	telegramBot,
	discordBot,
	dataAnalysis,
	webScraper,
	vmCare,
	browserTest,
	translateApp,
	browserGame,
	pythonTool,
	updatePackages,
].map((text) => {
	const { body, field } = frontMatter(text);
	return {
		name: field("name"),
		about: field("description"),
		icon: field("icon"),
		text: body,
		words: wordsOf(field("words")),
		isForVm: field("only") === "vm",
		from: "kite",
	};
});
