import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
export async function selectChoice(input: Locator, value: string) {
    input = input.and(input.page().locator('input[role="combobox"]'));
    await input.click();
    await expect(input).toHaveAttribute("aria-expanded", "true");
    const id = await input.getAttribute("aria-controls");
    await input
        .page()
        .locator(
            `[id=${JSON.stringify(id)}] [role="option"][data-value=${JSON.stringify(value)}]`,
        )
        .click();
}
