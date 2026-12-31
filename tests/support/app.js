// sw:AaLLlp4EcImAvOk4sZT1zg file
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "playwright-core";

// sw:AaLLlp4EcImAvOk5XBu1FQ
const LONGEST_WAIT = 5000;
// sw:AaLLlp4EcImAvOk6hb-fSw
const QUIET_TIME = 250;

// sw:AaLLlp4EcImAvOk7LvowFQ
const repository = fileURLToPath(new URL("../..", import.meta.url));
// sw:AaLLlp4EcImAvOk89BMPng
const movableClock = fileURLToPath(new URL("clock.js", import.meta.url));

// sw:AaLLlp4EcImAvOk9hLPeww
/**
 * Reads a value until it is the expected one, or for five seconds at most. Then
 * waits a moment and returns what it is by then, so a value that is only passed
 * through, such as a click counted twice, is noticed. It never fails itself: the
 * test compares what it returns.
 */
export async function settled(read, expected) {
	const deadline = Date.now() + LONGEST_WAIT;
	while (!isDeepStrictEqual(await read(), expected) && Date.now() < deadline) {
		await delay(20);
	}
	await delay(QUIET_TIME);
	return read();
}

// sw:AaLLlp4EcImAvOk-mQPPtg
/** Sends one request on a connection of its own and returns the answer. */
export async function send(url, { method = "GET", path, headers, body } = {}) {
	const { hostname, port } = new URL(url);
	const sent = request({ hostname, port, method, path, headers, agent: false });
	sent.end(body);
	const [answer] = await once(sent, "response");
	return {
		status: answer.statusCode,
		headers: answer.headers,
		text: await text(answer),
	};
}

// sw:AaLLlp4EcImAvOk_i86Dow
/**
 * Starts the app with its real start command on a free port and raises the click
 * count to the given number by single clicks sent as requests.
 */
export async function startAppAt(t, count, { withMovableClock = false } = {}) {
	let output = "";
	let server;
	let port = 0;

	async function start() {
		const startsAt = output.length;
		const address = () =>
			/https?:\/\/\S*:(\d+)/.exec(output.slice(startsAt))?.[1];
		// The variable of Node.js's test program is only meant for test files.
		const { NODE_TEST_CONTEXT: _, ...env } = process.env;
		server = spawn(
			process.execPath,
			[
				...(withMovableClock ? ["--import", movableClock] : []),
				"src/server.js",
			],
			{
				cwd: repository,
				env: { ...env, PORT: String(port) },
				stdio: ["ignore", "pipe", "pipe", "ipc"],
			},
		);
		for (const stream of [server.stdout, server.stderr]) {
			stream.setEncoding("utf8").on("data", (chunk) => {
				output += chunk;
			});
		}
		const deadline = Date.now() + 2 * LONGEST_WAIT;
		while (!address()) {
			if (server.exitCode !== null || Date.now() > deadline) {
				throw new Error(`The app logged no address:\n${output}`);
			}
			await delay(20);
		}
		port = Number(address());
	}

	async function stop() {
		if (server.exitCode === null && server.signalCode === null) {
			const exit = once(server, "exit");
			server.kill();
			await exit;
		}
	}

	t.after(stop);
	await start();
	const url = `http://127.0.0.1:${port}`;
	for (let click = 0; click < count; click++) {
		await send(url, { method: "POST", path: "/clicks" });
	}

	return {
		url,
		/** The click count, asked from the server without the page. */
		async count() {
			const answer = await send(url, { path: "/count" });
			return answer.status === 200
				? JSON.parse(answer.text).count
				: `no count, but status ${answer.status}`;
		},
		/** Everything the app has written to its log so far. */
		log: () => output,
		/** Ends the app and starts it again on the same port. */
		async restart() {
			await stop();
			await start();
		},
		/** The running process, for `advanceServerClock`. */
		process: () => server,
	};
}

// sw:AaLLlp4EcImAvOlAY2mR0g
/**
 * Opens the app in a browser of its own. The clock of the page stands still until
 * the test moves it, so on the page everything seems to happen at the same time:
 * Only the order of events, not a time, tells what came first. `device` is one of
 * Playwright's `devices`.
 */
export async function openVisitor(t, url, device = {}) {
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
	});
	t.after(() => browser.close());
	const context = await browser.newContext(device);
	context.setDefaultTimeout(2 * LONGEST_WAIT);
	const page = await context.newPage();
	const now = Date.now();
	await page.clock.install({ time: now });
	await page.clock.pauseAt(now + 1000);

	let loads = 0;
	let failedRequests = 0;
	let dialogs = 0;
	page.on("domcontentloaded", () => {
		loads++;
	});
	page.on("requestfailed", () => {
		failedRequests++;
	});
	page.on("dialog", (dialog) => {
		dialogs++;
		return dialog.dismiss();
	});

	await page.goto(url);
	const button = page.getByRole("button", { name: "Click me" });
	// Waits until the button can be clicked, without clicking it.
	await button.click({ trial: true });

	return {
		/** Clicks the button with the mouse, without waiting for anything after it. */
		async click(times = 1) {
			const { x, y, width, height } = await button.boundingBox();
			for (let click = 0; click < times; click++) {
				await page.mouse.click(x + width / 2, y + height / 2);
			}
		},
		/** All text a visitor can see on the page. */
		text: () => page.locator("body").innerText(),
		/** The numbers a visitor can see on the page; it should be only the count. */
		async number() {
			const visible = await page.locator("body").innerText();
			return (visible.match(/-?\d+/g) ?? []).join(" and ");
		},
		/** How often the page was loaded, so 1 means it was never reloaded. */
		loads: () => loads,
		/** How many requests of the page were refused or cancelled. */
		failedRequests: () => failedRequests,
		/** How many message windows the page has opened. */
		dialogs: () => dialogs,
		/** Moves the clock of the page and runs what is due on it. */
		advanceClock: (milliseconds) => page.clock.runFor(milliseconds),
		closeBrowser: () => browser.close(),
	};
}
