type Entry = { id: string; data: { order?: number | undefined } };

// getCollection returns id order; ask.yaml order is carried by `order`.
export const sortAsk = <T extends Entry>(entries: T[]): T[] =>
  [...entries].sort((a, b) => {
    const [x, y] = [a.data.order ?? Infinity, b.data.order ?? Infinity];
    return x === y ? a.id.localeCompare(b.id) : x < y ? -1 : 1;
  });
