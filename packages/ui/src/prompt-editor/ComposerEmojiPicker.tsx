import { useMemo, useState } from "react";
import { SmileIcon } from "lucide-react";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { COMPOSER_EMOJIS } from "@/prompt-editor/composerEmojiData.js";

export function ComposerEmojiPicker({
  open,
  onOpenChange,
  onPick,
  disabled = false,
  disabledReason,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const { intl } = useZCodeIntl();
  const [query, setQuery] = useState("");
  const label = intl.formatMessage({ id: "chat.composer.emojiPicker" });

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return COMPOSER_EMOJIS;
    }
    return COMPOSER_EMOJIS.filter(
      (emoji) => emoji.name.includes(normalized) || emoji.char === normalized,
    );
  }, [query]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery("");
    }
    onOpenChange(nextOpen);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <ControlHintTooltip title={disabledReason ?? label} shortcut="Shift+Alt+E">
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-md"
            className="gap-1 rounded-lg text-ui-base"
            onMouseDown={(event) => event.preventDefault()}
            aria-label={label}
            data-testid="composer-emoji-picker"
            disabled={disabled}
            title={disabledReason}
          >
            <SmileIcon className="size-4" />
            <span className="sr-only">{label}</span>
          </Button>
        </PopoverTrigger>
      </ControlHintTooltip>
      <PopoverContent align="end" side="top" className="w-80 gap-2 p-2">
        <Input
          autoFocus
          size="sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={intl.formatMessage({ id: "chat.composer.emojiSearch" })}
          aria-label={intl.formatMessage({ id: "chat.composer.emojiSearch" })}
          onKeyDown={(event) => {
            if (event.key === "Enter" && results[0]) {
              event.preventDefault();
              onPick(results[0].char);
            }
          }}
        />
        {results.length === 0 ? (
          <p className="px-1 py-6 text-center text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "chat.composer.emojiEmpty" })}
          </p>
        ) : (
          <div className="grid max-h-64 grid-cols-8 gap-0.5 overflow-y-auto">
            {results.map((emoji) => (
              <button
                key={emoji.char}
                type="button"
                // 防止点击时把焦点移出搜索框，选择后还能继续筛选和插入多个 emoji。
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(emoji.char)}
                title={emoji.name}
                aria-label={emoji.name}
                className="flex size-8 items-center justify-center rounded-md text-lg leading-none transition-colors hover:bg-accent focus-visible:bg-accent"
              >
                {emoji.char}
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
