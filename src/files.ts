import type { SupabaseClient } from "@supabase/supabase-js";
export const limit = 10 * 1024 * 1024;
export type Metadata = {
	name: string;
	size: number;
	type: string;
	hash: string;
};
export type Objects = {
	put: (id: string, blob: Blob) => Promise<void>;
	get: (id: string) => Promise<Blob>;
	remove: (id: string) => Promise<void>;
};
export async function digest(blob: Blob) {
	const bytes = new Uint8Array(
		await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
	);
	return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function describe(name: string, blob: Blob): Promise<Metadata> {
	if (!blob.size || blob.size > limit)
		throw Error("Choose a file up to 10 MiB.");
	if (!name.trim() || name.length > 150 || /[\\/\p{Cc}]/u.test(name))
		throw Error(
			"Choose a shorter file name without slashes or control characters.",
		);
	const head = Array.from(
		new Uint8Array(await blob.slice(0, 12).arrayBuffer()),
	);
	const prefix = (...numbers: number[]) =>
		numbers.every((n, i) => n === head[i]);
	const type = prefix(137, 80, 78, 71, 13, 10, 26, 10)
		? "image/png"
		: prefix(255, 216, 255)
			? "image/jpeg"
			: prefix(82, 73, 70, 70) &&
					String.fromCharCode(...head.slice(8)) === "WEBP"
				? "image/webp"
				: prefix(37, 80, 68, 70, 45)
					? "application/pdf"
					: "";
	if (!type || type !== blob.type)
		throw Error("Choose a JPEG, PNG, WebP or PDF with a matching file type.");
	return { name, size: blob.size, type, hash: await digest(blob) };
}
export async function verify(blob: Blob, meta: Metadata) {
	if (blob.size !== meta.size || (await digest(blob)) !== meta.hash)
		throw Error("File integrity check failed. Retry the transfer.");
}
export function bucket(service: SupabaseClient, owner: string): Objects {
	const files = service.storage.from("play");
	const path = (id: string) => `${owner}/${id}`;
	return {
		async put(id, blob) {
			const { error } = await files.upload(path(id), blob, {
				upsert: false,
				contentType: blob.type,
			});
			if (
				error &&
				String(error.statusCode) !== "409" &&
				!/already exists/i.test(error.message)
			)
				throw error;
		},
		async get(id) {
			const { data, error } = await files.download(path(id));
			if (error) throw error;
			return data;
		},
		async remove(id) {
			const { error } = await files.remove([path(id)]);
			if (error) throw error;
		},
	};
}
