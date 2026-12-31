// sw:AaLLy5UddbyXI58EyqmOTw file
// sw:AaLLy5UddbyXI58FEJ1lkw
const TIME_LIMIT = 2000;
// sw:AaLLy5UddbyXI58GDdhaUw
const PAUSE_AFTER_FAILED_TRY = 1000;

// sw:AaLLy5UddbyXI58H3siUbg
const output = document.querySelector("output");
// sw:AaLLy5UddbyXI58IeVi05Q
const button = document.querySelector("button");

// sw:AaLLy5UddbyXI58J1zln3A
// Requests are numbered in the order they are made.
let lastRequest = 0;

// sw:AaLLy5UddbyXI58Kwr1x7A
// What the page shows. `lastRequestBefore` is the last request made before the
// page first received this run mark.
let shown = {
	count: Number(output.textContent),
	run: output.dataset.run,
	lastRequestBefore: 0,
};

// sw:AaLLy5UddbyXI58LgHnH3w
let questionUnderWay = false;
// sw:AaLLy5UddbyXI58MsK_fpw
let clickFailedMeanwhile = false;
// sw:AaLLy5UddbyXI58NPTRHbQ
let nextTry;

// sw:AaLLy5UddbyXI58OMuT02A
/**
 * Shows the count of an answer unless it is older than the one shown. Returns
 * false if the page can't tell which of the two is newer.
 */
function showCount({ count, run }, request) {
	if (run === shown.run) {
		if (count > shown.count) {
			shown.count = count;
			output.textContent = count;
		}
		return true;
	}
	// Only a request made after the page knew the run it shows can't have been
	// answered by an earlier run.
	if (request <= shown.lastRequestBefore) {
		return false;
	}
	shown = { count, run, lastRequestBefore: lastRequest };
	output.textContent = count;
	return true;
}

// sw:AaLLy5UddbyXI58PxWyyvA
/**
 * Sends one request, gives it up after two seconds and shows the answered count.
 * Returns whether the answer was usable.
 */
async function requestCount(method, path) {
	const request = ++lastRequest;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIME_LIMIT);
	try {
		// Without keepalive: Chromium doesn't cancel such a request on abort.
		const response = await fetch(path, { method, signal: controller.signal });
		const answer = await response.json();
		return (
			response.ok &&
			Number.isInteger(answer.count) &&
			typeof answer.run === "string" &&
			showCount(answer, request)
		);
	} catch {
		// Visitors see no notice; the question that follows tells the server's log.
		return false;
	} finally {
		clearTimeout(timer);
	}
}

// sw:AaLLy5UddbyXI58QVMPHKw
/**
 * Asks for the count until there is a usable answer to a question sent after the
 * last failed click. Only one question is under way at a time.
 */
async function askCount() {
	if (questionUnderWay) {
		clickFailedMeanwhile = true;
		return;
	}
	clearTimeout(nextTry);
	questionUnderWay = true;
	clickFailedMeanwhile = false;
	const usable = await requestCount("GET", "/count");
	questionUnderWay = false;
	if (!usable) {
		nextTry = setTimeout(askCount, PAUSE_AFTER_FAILED_TRY);
	} else if (clickFailedMeanwhile) {
		askCount();
	}
}

// sw:AaLLy5UddbyXI58RiaIJmw
/** Sends one click, once. Without a usable answer, the page asks for the count. */
async function sendClick() {
	if (!(await requestCount("POST", "/clicks"))) {
		askCount();
	}
}

// A page the browser brings back as it was left shows an old count.
window.addEventListener("pageshow", (event) => {
	if (event.persisted) {
		window.location.reload();
	}
});

button.addEventListener("click", sendClick);
button.disabled = false;
