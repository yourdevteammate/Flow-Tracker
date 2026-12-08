// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { SectionHeader } from "./section-header";

const NAME = "Discovery";

function typeInto(input: HTMLInputElement, next: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, next);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(target: HTMLElement, key: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

async function renderHeader({
  canRename,
  onRename,
  onDelete,
}: {
  canRename: boolean;
  onRename: (name: string) => Promise<unknown>;
  onDelete?: () => void;
}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <SectionHeader
        id="section-1"
        name={NAME}
        taskCount={3}
        trackedSeconds={3600}
        collapsed={false}
        canRename={canRename}
        pending={false}
        onToggle={vi.fn()}
        onRename={onRename}
        {...(onDelete ? { onDelete } : {})}
      />,
    ),
  );
  const click = async (element: Element) => {
    await act(async () => {
      element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  };
  const close = async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  };
  return { container, click, close };
}

describe("section header renaming", () => {
  it("opens the name for editing when the name is clicked", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      const nameButton = header.container.querySelector('button[title="Click to rename"]');
      expect(nameButton?.textContent).toBe(NAME);
      await header.click(nameButton!);
      const input = header.container.querySelector<HTMLInputElement>(
        `input[aria-label="Rename ${NAME} section"]`,
      );
      expect(input?.value).toBe(NAME);
    } finally {
      await header.close();
    }
  });

  it("saves the typed name when Enter is pressed", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      await header.click(header.container.querySelector('button[title="Click to rename"]')!);
      const input = header.container.querySelector<HTMLInputElement>(
        `input[aria-label="Rename ${NAME} section"]`,
      )!;
      typeInto(input, "  Discovery Queue  ");
      await press(input, "Enter");
      expect(onRename).toHaveBeenCalledWith("Discovery Queue");
    } finally {
      await header.close();
    }
  });

  it("saves the typed name when the field loses focus", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      await header.click(header.container.querySelector('button[title="Click to rename"]')!);
      const input = header.container.querySelector<HTMLInputElement>(
        `input[aria-label="Rename ${NAME} section"]`,
      )!;
      typeInto(input, "Discovery Backlog");
      await act(async () => {
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      expect(onRename).toHaveBeenCalledWith("Discovery Backlog");
    } finally {
      await header.close();
    }
  });

  it("keeps the old name when editing is cancelled", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      await header.click(header.container.querySelector('button[title="Click to rename"]')!);
      const input = header.container.querySelector<HTMLInputElement>(
        `input[aria-label="Rename ${NAME} section"]`,
      )!;
      typeInto(input, "Discarded");
      await press(input, "Escape");
      expect(onRename).not.toHaveBeenCalled();
      expect(
        header.container.querySelector(`input[aria-label="Rename ${NAME} section"]`),
      ).toBeNull();
      expect(header.container.querySelector('button[title="Click to rename"]')?.textContent).toBe(
        NAME,
      );
    } finally {
      await header.close();
    }
  });

  it("does not rename to a blank name", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      await header.click(header.container.querySelector('button[title="Click to rename"]')!);
      const input = header.container.querySelector<HTMLInputElement>(
        `input[aria-label="Rename ${NAME} section"]`,
      )!;
      typeInto(input, "   ");
      await act(async () => {
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      expect(onRename).not.toHaveBeenCalled();
      expect(header.container.querySelector('button[title="Click to rename"]')?.textContent).toBe(
        NAME,
      );
    } finally {
      await header.close();
    }
  });

  it("offers renaming only to people allowed to manage the project", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: false, onRename });
    try {
      expect(header.container.querySelector('button[title="Click to rename"]')).toBeNull();
      expect(
        header.container.querySelector(`button[aria-label="Rename ${NAME} section"]`),
      ).toBeNull();
      expect(header.container.querySelector("span")?.textContent).toContain(NAME);
    } finally {
      await header.close();
    }
  });

  it("keeps the rename control reachable without hovering", async () => {
    const onRename = vi.fn(async () => undefined);
    const header = await renderHeader({ canRename: true, onRename });
    try {
      const pencil = header.container.querySelector<HTMLButtonElement>(
        `button[aria-label="Rename ${NAME} section"]`,
      );
      expect(pencil).not.toBeNull();
      await header.click(pencil!);
      expect(
        header.container.querySelector(`input[aria-label="Rename ${NAME} section"]`),
      ).not.toBeNull();
    } finally {
      await header.close();
    }
  });
});
