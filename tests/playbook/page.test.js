// sw:AaLLlp4EcImAvOkiN-TZwQ file
import assert from "node:assert/strict";
import { test } from "node:test";
import { openVisitor, settled, startAppAt } from "../support/app.js";
import { startRelay } from "../support/network.js";

// sw:AaLLlp4EcImAvOkj-y1iRQ
test("fresh_app_shows_zero", async (t) => {
	const app = await startAppAt(t, 0);

	const visitor = await openVisitor(t, app.url);

	assert.equal(await settled(visitor.number, "0"), "0");
});

// sw:AaLLlp4EcImAvOkkJKHWBg
test("opened_page_shows_current_count", async (t) => {
	const app = await startAppAt(t, 12);

	const visitor = await openVisitor(t, app.url);

	assert.equal(await settled(visitor.number, "12"), "12");
});

// sw:AaLLlp4EcImAvOkl_4Ud1A
test("own_click_updates_page", async (t) => {
	const app = await startAppAt(t, 12);
	const visitor = await openVisitor(t, app.url);
	const before = await settled(visitor.number, "12");

	await visitor.click();

	const after = await settled(visitor.number, "13");
	assert.deepEqual(
		{ before, after, loads: visitor.loads() },
		{ before: "12", after: "13", loads: 1 },
	);
});

// sw:AaLLlp4EcImAvOkmnSdIJw
test("clicks_without_connection_do_not_count_later", async (t) => {
	const app = await startAppAt(t, 12);
	const relay = await startRelay(t, app);
	const visitor = await openVisitor(t, relay.url);
	const before = await settled(visitor.number, "12");
	const held = () => relay.heldRequests("clicks");
	const questions = async () => ({
		sent: relay.received("questions"),
		held: relay.heldRequests("questions"),
	});

	// The first click is refused at once, and so is the question after it.
	relay.set({ clicks: "refuse", questions: "refuse" });
	await visitor.click();
	const refused = await settled(visitor.failedRequests, 2);
	// The other three meet silence and are given up after two seconds, not earlier.
	relay.set({ clicks: "hold requests", questions: "hold requests" });
	await visitor.click(3);
	const heldAtFirst = await settled(held, 3);
	await visitor.advanceClock(1900);
	const heldJustBefore = await settled(held, 3);
	await visitor.advanceClock(100);
	const heldAfterTwoSeconds = await settled(held, 0);

	// The page asked again one second after the refused question. This question
	// meets silence too and is given up after two seconds, not earlier. One second
	// later the page asks again, and the same happens to that question.
	const asking = {};
	asking.second = await settled(questions, { sent: 2, held: 1 });
	await visitor.advanceClock(900);
	asking.secondJustBefore = await settled(questions, { sent: 2, held: 1 });
	await visitor.advanceClock(100);
	asking.secondGivenUp = await settled(questions, { sent: 2, held: 0 });
	await visitor.advanceClock(1000);
	asking.third = await settled(questions, { sent: 3, held: 1 });
	await visitor.advanceClock(2000);
	asking.thirdGivenUp = await settled(questions, { sent: 3, held: 0 });

	await relay.reconnect();
	await visitor.advanceClock(1000);
	asking.reconnected = await settled(questions, { sent: 4, held: 0 });
	const reconnected = await settled(visitor.number, "12");
	await visitor.click();
	const after = await settled(visitor.number, "13");
	await visitor.advanceClock(60_000);
	const aMinuteLater = await settled(visitor.number, "13");

	assert.deepEqual(
		{
			before,
			refused,
			heldAtFirst,
			heldJustBefore,
			heldAfterTwoSeconds,
			asking,
			reconnected,
			after,
			aMinuteLater,
			count: await app.count(),
			loads: visitor.loads(),
		},
		{
			before: "12",
			refused: 2,
			heldAtFirst: 3,
			heldJustBefore: 3,
			heldAfterTwoSeconds: 0,
			asking: {
				second: { sent: 2, held: 1 },
				secondJustBefore: { sent: 2, held: 1 },
				secondGivenUp: { sent: 2, held: 0 },
				third: { sent: 3, held: 1 },
				thirdGivenUp: { sent: 3, held: 0 },
				reconnected: { sent: 4, held: 0 },
			},
			reconnected: "12",
			after: "13",
			aMinuteLater: "13",
			count: 13,
			loads: 1,
		},
	);
});

// sw:AaLLlp4EcImAvOknPgPOuA
test("click_without_answer_is_shown_by_asking", async (t) => {
	const app = await startAppAt(t, 12);
	const relay = await startRelay(t, app);
	const visitor = await openVisitor(t, relay.url);
	const heldClicks = () => relay.heldAnswers("clicks");
	const heldQuestions = () => relay.heldAnswers("questions");
	const state = async () => ({
		count: await app.count(),
		clicksSent: relay.received("clicks"),
		loads: visitor.loads(),
	});
	relay.set({ clicks: "hold answers" });

	await visitor.click();
	const first = { heldAnswers: await settled(heldClicks, [13]) };
	first.unanswered = await settled(visitor.number, "12");
	await visitor.advanceClock(2000);
	first.afterTwoSeconds = await settled(visitor.number, "13");
	Object.assign(first, await state());

	// The page has stopped asking by now. For the next click without an answer it
	// has to start again.
	await visitor.click();
	const second = { heldAnswers: await settled(heldClicks, [13, 14]) };
	second.unanswered = await settled(visitor.number, "13");
	await visitor.advanceClock(2000);
	second.afterTwoSeconds = await settled(visitor.number, "14");
	Object.assign(second, await state());

	// This click is refused, and the answer to the question after it is slow. The
	// next click is answered sooner, so the 14 arrives when the page shows 15. The
	// clock of the page hasn't moved, so the 14 is still in time.
	relay.set({ clicks: "refuse", questions: "hold answers" });
	await visitor.click();
	const slow = { heldAnswers: await settled(heldQuestions, [14]) };
	relay.set({ clicks: "pass" });
	await visitor.click();
	slow.afterNextClick = await settled(visitor.number, "15");
	await relay.releaseLastAnswer();
	slow.afterSlowAnswer = await settled(visitor.number, "15");
	Object.assign(slow, await state());

	assert.deepEqual(
		{ first, second, slow },
		{
			first: {
				heldAnswers: [13],
				unanswered: "12",
				afterTwoSeconds: "13",
				count: 13,
				clicksSent: 1,
				loads: 1,
			},
			second: {
				heldAnswers: [13, 14],
				unanswered: "13",
				afterTwoSeconds: "14",
				count: 14,
				clicksSent: 2,
				loads: 1,
			},
			slow: {
				heldAnswers: [14],
				afterNextClick: "15",
				afterSlowAnswer: "15",
				count: 15,
				clicksSent: 4,
				loads: 1,
			},
		},
	);
});

// sw:AaLLlp4EcImAvOkoggJx4Q
test("quick_clicks_answered_in_reverse_show_latest_count", async (t) => {
	const app = await startAppAt(t, 5);
	const relay = await startRelay(t, app);
	const visitor = await openVisitor(t, relay.url);
	relay.set({ clicks: "hold answers" });
	const heldAnswers = () => relay.heldAnswers("clicks");

	// Each click reaches the app before the next one, but none is answered yet.
	await visitor.click();
	await settled(heldAnswers, [6]);
	await visitor.click();
	await settled(heldAnswers, [6, 7]);
	await visitor.click();
	const held = await settled(heldAnswers, [6, 7, 8]);

	await relay.releaseLastAnswer();
	const afterThird = await settled(visitor.number, "8");
	await relay.releaseLastAnswer();
	const afterSecond = await settled(visitor.number, "8");
	await relay.releaseLastAnswer();
	const afterFirst = await settled(visitor.number, "8");

	assert.deepEqual(
		{
			held,
			afterThird,
			afterSecond,
			afterFirst,
			count: await app.count(),
		},
		{
			held: [6, 7, 8],
			afterThird: "8",
			afterSecond: "8",
			afterFirst: "8",
			count: 8,
		},
	);
});
