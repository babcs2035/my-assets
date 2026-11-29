// キーボードやタッチでも行の移動先を選べるようにする．
"use client";

import { ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** ドラッグと同じ並び順に反映するため，移動先の位置を指定する． */
export function ReorderMenu({
  label,
  index,
  count,
  disabled,
  onMove,
}: {
  label: string;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (target: number) => void;
}): React.JSX.Element | null {
  if (count < 2) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={label}
          title="並び順を変更"
        >
          <ListOrdered aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>移動先</DropdownMenuLabel>
        {Array.from({ length: count }, (_, target) => (
          <DropdownMenuItem
            key={target}
            disabled={target === index}
            onSelect={() => onMove(target)}
          >
            {target + 1} 番目{target === index ? "（現在）" : ""}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
