"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type * as React from "react";
import {
  type ChevronProps,
  DayFlag,
  DayPicker,
  SelectionState,
  UI,
} from "react-day-picker";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

/** カレンダーのナビゲーションに使う矢印を描画する． */
function CalendarChevron({
  orientation,
  ...props
}: ChevronProps): React.JSX.Element {
  return orientation === "left" ? (
    <ChevronLeft className="h-4 w-4" {...props} />
  ) : (
    <ChevronRight className="h-4 w-4" {...props} />
  );
}

/** アプリ共通のスタイルでカレンダーを描画する． */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps): React.JSX.Element {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        [UI.Months]: "w-full flex flex-col sm:flex-row gap-4",
        [UI.Month]: "w-full space-y-4",
        [UI.CaptionLabel]: "text-sm font-medium",
        [UI.Nav]: "space-x-1 flex items-center",
        [UI.PreviousMonthButton]: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100 absolute left-1",
        ),
        [UI.NextMonthButton]: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100 absolute right-1",
        ),
        [UI.Weekdays]: "grid grid-cols-7 w-full",
        [UI.Weekday]:
          "text-muted-foreground text-center font-normal text-xs py-2",
        [UI.Day]: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-full p-0 font-normal rounded-none border-0 justify-start items-start",
        ),
        [SelectionState.selected]:
          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        [DayFlag.today]: "bg-accent text-accent-foreground",
        [DayFlag.outside]:
          "day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground aria-selected:opacity-30",
        [DayFlag.disabled]: "text-muted-foreground opacity-50",
        [SelectionState.range_middle]:
          "aria-selected:bg-accent aria-selected:text-accent-foreground",
        [DayFlag.hidden]: "invisible",
        ...classNames,
      }}
      components={{ Chevron: CalendarChevron }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
