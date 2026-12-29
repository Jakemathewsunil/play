import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
	configFile: false,
	build: { outDir: "artifacts/app" },
	preview: { host: "127.0.0.1", port: 4347, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome" });
const url = "http://127.0.0.1:4347/#Storage";
const open = async () => {
	const page = await (await browser.newContext()).newPage();
	page.setDefaultTimeout(6000);
	page.on("pageerror", (e) => {
		throw e;
	});
	page.on("dialog", (d) => d.accept());
	await page.goto(url);
	return page;
};
const save = async (page) => {
	const wait = page.waitForEvent("download");
	await page.getByRole("button", { name: "Download backup" }).click();
	return wait;
};
try {
	const page = await open();
	await page.getByLabel("Add a file").setInputFiles({
		name: "ticket.pdf",
		mimeType: "application/pdf",
		buffer: Buffer.from("%PDF-1.7 ticket"),
	});
	await page.getByRole("button", { name: "Download ticket.pdf" }).waitFor();
	await page.goto(url.replace("Storage", "Categories"));
	await page.getByLabel("Category name").fill("Garden");
	await page.getByRole("button", { name: "Add", exact: true }).click();
	await page.getByText("Garden").waitFor();
	await page.goto(url);
	const file = await save(page);
	assert.match(file.suggestedFilename(), /^Play-backup-\d{4}-\d\d-\d\d\.zip$/);
	await page.getByText("Backed up 1 record and 1 file.").waitFor();
	await page.getByText(/Last backup here/).waitFor();
	const zip = await file.path();
	const choose = (p, buffer) =>
		p
			.getByLabel("Restore from a backup")
			.setInputFiles(
				buffer
					? { name: "x.zip", mimeType: "application/zip", buffer }
					: zip,
			);
	await choose(page);
	await page.getByText("Nothing is missing.").waitFor();
	console.log("Download and unchanged check passed");
	await page.getByRole("button", { name: "Delete ticket.pdf" }).click();
	await page.getByText("No private files yet.").waitFor();
	await page.getByText("1 item can be added back.").waitFor();
	await page.getByRole("button", { name: "Add back missing items" }).click();
	await page.getByText("Restored 1 item.").waitFor();
	await page.getByRole("button", { name: "Download ticket.pdf" }).waitFor();
	const other = await open();
	await choose(other, Buffer.from("not a backup"));
	await other.getByRole("alert").getByText(/complete Play backup/).waitFor();
	await choose(other);
	await other.getByRole("button", { name: "Add back missing items" }).click();
	await other.getByText("Restored 2 items.").waitFor();
	const wait = other.waitForEvent("download");
	await other.getByRole("button", { name: "Download ticket.pdf" }).click();
	const { readFile } = await import("node:fs/promises");
	assert.equal(await readFile(await (await wait).path(), "utf8"), "%PDF-1.7 ticket");
	await other.goto(url.replace("Storage", "Categories"));
	await other.getByText("Garden").waitFor();
	console.log("Undelete, bad file and second device restore passed");
} finally {
	await browser.close();
	await server.close();
}
