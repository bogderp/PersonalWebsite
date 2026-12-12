import type { Locator, Page } from "@playwright/test";

// The two-up and deck layouts regroup beats at runtime, so the director's beat index (the canvas's
// data-beat) is the DOM position among article.beat, not the content index.
const DOM_INDEX = (el: Element) => [...document.querySelectorAll("article.beat")].findIndex((a) => a === el || a.contains(el));

/** The canvas data-beat the director reports while `beat` is active. */
export const domIndex = (beat: Locator): Promise<string> => beat.evaluate(DOM_INDEX).then(String);

/** The beat's own article by content index, wherever the layout moved it. */
export const beatAt = (page: Page, index: number): Locator => page.locator(`article[data-beat="${index}"]:not([data-group])`);
