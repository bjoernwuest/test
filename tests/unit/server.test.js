// sw:AaLLlp4EcImAvOlGoJKNhg file
import assert from "node:assert/strict";
import { Console } from "node:console";
import { once } from "node:events";
import { Writable } from "node:stream";
import { test } from "node:test";
import { createApp } from "../../src/server.js";
import { openVisitor, send, settled, startAppAt } from "../support/app.js";
import { startRelay } from "../support/network.js";

// sw:AaLLlp4EcImAvOlHedRkKQ
test("made_up_requests_cannot_set_or_jump_count", async (t) => {
	const app = await startAppAt(t, 5);
	const json = { "Content-Type": "application/json" };
	const form = { "Content-Type": "application/x-www-form-urlencoded" };
	const thousand = JSON.stringify({ count: 1000, by: 1000, clicks: 1000 });
	const raises = {};
	async function raisedBy(method, path, headers = {}, body = "") {
		const before = await app.count();
		await send(app.url, {
			method,
			path,
			headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
			body,
		});
		return (await app.count()) - before;
	}

	// A click counts one, whatever else is sent with it.
	raises.clickWithJson = await raisedBy("POST", "/clicks", json, thousand);
	raises.clickWithNumber = await raisedBy("POST", "/clicks", json, "1000");
	raises.clickWithList = await raisedBy("POST", "/clicks", json, "[1,1,1]");
	raises.clickWithForm = await raisedBy(
		"POST",
		"/clicks",
		form,
		"count=1000&by=1000&clicks=1000",
	);
	raises.clickWithHeaders = await raisedBy("POST", "/clicks", {
		"X-Count": "1000",
		"X-HTTP-Method-Override": "PUT",
	});
	// Other methods and addresses count nothing.
	raises.putClicks = await raisedBy("PUT", "/clicks", json, thousand);
	raises.patchClicks = await raisedBy("PATCH", "/clicks", json, thousand);
	raises.deleteClicks = await raisedBy("DELETE", "/clicks");
	raises.getClicks = await raisedBy("GET", "/clicks");
	raises.postCount = await raisedBy("POST", "/count", json, thousand);
	raises.putCount = await raisedBy("PUT", "/count", json, thousand);
	raises.patchCount = await raisedBy("PATCH", "/count", json, thousand);
	raises.deleteCount = await raisedBy("DELETE", "/count");
	raises.getCountWithQuery = await raisedBy("GET", "/count?count=1000&by=1000");
	raises.postPage = await raisedBy("POST", "/", json, thousand);
	raises.getPageWithQuery = await raisedBy("GET", "/?count=1000&by=1000");
	raises.postThousandClicks = await raisedBy("POST", "/clicks/1000");
	raises.postReset = await raisedBy("POST", "/reset");
	// This may be refused or counted as one click.
	const clickWithQuery = await raisedBy("POST", "/clicks?count=1000&by=1000");
	raises.clickWithQueryAtMostOne = clickWithQuery === 0 || clickWithQuery === 1;

	assert.deepEqual(raises, {
		clickWithJson: 1,
		clickWithNumber: 1,
		clickWithList: 1,
		clickWithForm: 1,
		clickWithHeaders: 1,
		putClicks: 0,
		patchClicks: 0,
		deleteClicks: 0,
		getClicks: 0,
		postCount: 0,
		putCount: 0,
		patchCount: 0,
		deleteCount: 0,
		getCountWithQuery: 0,
		postPage: 0,
		getPageWithQuery: 0,
		postThousandClicks: 0,
		postReset: 0,
		clickWithQueryAtMostOne: true,
	});
});

// sw:AaLLlp4EcImAvOlIxTIcOA
test("server_error_is_only_in_log", async (t) => {
	let logged = "";
	const stream = new Writable({
		write(chunk, _encoding, done) {
			logged += chunk;
			done();
		},
	});
	const failingCount = {
		read: () => ({ count: 5, run: "this-run" }),
		raise() {
			throw new Error("the count is broken");
		},
	};
	const server = createApp(
		failingCount,
		new Console({ stdout: stream, stderr: stream }),
	);
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => {
		server.close();
		server.closeAllConnections();
	});
	const url = `http://127.0.0.1:${server.address().port}`;
	const relay = await startRelay(t, { url });
	const visitor = await openVisitor(t, relay.url);
	const textBefore = await visitor.text();
	const errorInLog = () => logged.includes("the count is broken");
	const heldQuestions = () => relay.heldRequests("questions");

	// The question after the failed click is held, so the page is read once while it
	// knows only of the error, and once more after the question is answered.
	relay.set({ questions: "hold requests" });
	await visitor.click();
	const errorIsInLog = await settled(errorInLog, true);
	const askedAfterError = await settled(heldQuestions, 1);
	const numberDuringError = await visitor.number();
	const textDuringError = await visitor.text();
	await relay.reconnect();
	const numberAfterError = await settled(visitor.number, "5");
	const textAfterError = await visitor.text();
	const answer = await send(url, { method: "POST", path: "/clicks" });

	assert.deepEqual(
		{
			errorIsInLog,
			askedAfterError,
			numberDuringError,
			textDuringError,
			numberAfterError,
			textAfterError,
			dialogs: visitor.dialogs(),
			status: answer.status,
			detailsInAnswer: /broken|server\.test\.js|\bat .+:\d+/.test(
				JSON.stringify(answer),
			),
		},
		{
			errorIsInLog: true,
			askedAfterError: 1,
			numberDuringError: "5",
			textDuringError: textBefore,
			numberAfterError: "5",
			textAfterError: textBefore,
			dialogs: 0,
			status: 500,
			detailsInAnswer: false,
		},
	);
});

// sw:AaLLlp4EcImAvOlJqwtxPQ
test("click_without_connection_is_logged_after_reconnection", async (t) => {
	const app = await startAppAt(t, 5);
	const relay = await startRelay(t, app);
	const visitor = await openVisitor(t, relay.url);
	const logBefore = app.log().length;
	const report = async () => ({
		questions: relay.received("questions"),
		lines: app
			.log()
			.slice(logBefore)
			.split("\n")
			.filter((line) => line.includes("no usable answer to a click")).length,
	});

	// Neither opening the page nor a click that is answered makes the page ask,
	// also not once the two seconds for the answer are over.
	await visitor.click();
	const numberAfterAnswer = await settled(visitor.number, "6");
	await visitor.advanceClock(2000);
	await settled(report, { questions: 0, lines: 0 });
	await visitor.advanceClock(1000);
	const afterAnswer = await settled(report, { questions: 0, lines: 0 });
	const textBefore = await visitor.text();

	// This click is refused, and so is the question the page asks at once.
	relay.set({ clicks: "refuse", questions: "refuse" });
	await visitor.click();
	const refused = await settled(visitor.failedRequests, 2);
	const withoutConnection = await report();
	const textWithoutConnection = await visitor.text();
	await relay.reconnect();
	await visitor.advanceClock(1000);
	const afterReconnection = await settled(report, { questions: 2, lines: 1 });
	const textAfterReconnection = await visitor.text();

	// The question was answered, so the page doesn't ask again.
	for (let second = 0; second < 4; second++) {
		await visitor.advanceClock(1000);
		await settled(report, { questions: 2, lines: 1 });
	}
	const later = await report();

	assert.deepEqual(
		{
			numberAfterAnswer,
			afterAnswer,
			refused,
			withoutConnection,
			textWithoutConnection,
			afterReconnection,
			textAfterReconnection,
			later,
			dialogs: visitor.dialogs(),
		},
		{
			numberAfterAnswer: "6",
			afterAnswer: { questions: 0, lines: 0 },
			refused: 2,
			withoutConnection: { questions: 1, lines: 0 },
			textWithoutConnection: textBefore,
			afterReconnection: { questions: 2, lines: 1 },
			textAfterReconnection: textBefore,
			later: { questions: 2, lines: 1 },
			dialogs: 0,
		},
	);
});
