const SMALL = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'by', 'with', 'from', 'as', 'per', 'vs', 'via']);

export function titleCase(text) {
	return String(text ?? '').replace(/[A-Za-z][A-Za-z'’]*/g, (word, at, all) => {
		const last = at + word.length === all.length;
		if (at && ((SMALL.has(word) && !last) || /['’]/.test(all[at - 1]))) return word;
		return /^e[A-Z]/.test(word) || (word === 'e' && all[at + 1] === '-') ? word : word[0].toUpperCase() + word.slice(1);
	});
}