import { Pressable, ScrollView, Text } from "react-native";

interface ChipGroupProps<T extends string> {
    /** What the choice is about, read by the screen reader. */
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}

/** One choice among a few, on a line that scrolls sideways if needed. */
export function ChipGroup<T extends string>({
    label,
    options,
    value,
    onChange,
}: ChipGroupProps<T>) {
    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="radiogroup"
            accessibilityLabel={label}
            contentContainerClassName="gap-2"
        >
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityLabel={option.label}
                        aria-checked={selected}
                        onPress={() => onChange(option.value)}
                        // 36 px pill + 4 px of touch area on each side = 44 px target.
                        hitSlop={4}
                        className={`min-h-[36px] justify-center rounded-full px-4 ${
                            selected ? "bg-chip-selected" : "bg-chip"
                        }`}
                    >
                        <Text
                            className={`text-sm ${
                                selected
                                    ? "font-semibold text-on-chip-selected"
                                    : "text-foreground"
                            }`}
                        >
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}
