import { useState, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { TextButton, type IconName } from "./text-button";

type FieldProps = { label: string; hint?: string; children: ReactNode };

export function Field({ label, hint, children }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {hint && <Text style={styles.hint}>{hint}</Text>}
      {children}
    </View>
  );
}

type TextFieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  hint?: string;
};

export function TextField({ label, hint, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.inkMuted}
        {...input}
        style={styles.input}
      />
    </Field>
  );
}

type ChoiceProps = {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  /** Shown as a dot beside the label. */
  color?: string;
  role: "radio" | "checkbox";
};

export function Choice({
  label,
  isSelected,
  onPress,
  color,
  role,
}: ChoiceProps) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: isSelected }}
      aria-checked={isSelected}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.choice, isSelected && styles.choiceSelected]}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text
        style={[styles.choiceLabel, isSelected && styles.choiceLabelSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

type CheckboxProps = {
  label: string;
  isChecked: boolean;
  onPress: () => void;
};

/** A statement to agree to, rather than an option among others. */
export function Checkbox({ label, isChecked, onPress }: CheckboxProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isChecked }}
      aria-checked={isChecked}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.checkbox}
    >
      <View style={[styles.box, isChecked && styles.boxChecked]}>
        {isChecked && <Text style={styles.tick}>✓</Text>}
      </View>
      <Text style={styles.checkboxLabel}>{label}</Text>
    </Pressable>
  );
}

export function ChoiceList({ children }: { children: ReactNode }) {
  return <View style={styles.choices}>{children}</View>;
}

type SubmitProps = { label: string; isBusy: boolean; onPress: () => void };

export function SubmitButton({ label, isBusy, onPress }: SubmitProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: isBusy, disabled: isBusy }}
      disabled={isBusy}
      onPress={onPress}
      style={[styles.submit, isBusy && styles.submitBusy]}
    >
      <Text style={styles.submitLabel}>{label}</Text>
    </Pressable>
  );
}

export function FormError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {text}
    </Text>
  );
}

type RemoveProps = {
  label: string;
  icon?: IconName;
  confirmation: string;
  onConfirm: () => void;
};

export function RemoveButton({
  label,
  icon,
  confirmation,
  onConfirm,
}: RemoveProps) {
  const [isConfirming, setIsConfirming] = useState(false);

  if (!isConfirming) {
    return (
      <TextButton
        isDestructive
        icon={icon}
        label={label}
        onPress={() => setIsConfirming(true)}
      />
    );
  }
  return (
    <View style={styles.confirmation}>
      <Text style={styles.confirmationText}>{confirmation}</Text>
      <View style={styles.confirmationActions}>
        <TextButton isDestructive label="Ja, ta bort" onPress={onConfirm} />
        <TextButton label="Avbryt" onPress={() => setIsConfirming(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  label: { color: colors.ink, fontFamily: fonts.bold, fontSize: 18 },
  hint: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.inkMuted,
    borderRadius: spacing.sm,
    borderWidth: 1,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 18,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
  },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  choice: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: touchTarget / 2,
    borderWidth: 2,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
  },
  choiceSelected: { borderColor: colors.ink },
  choiceLabel: { color: colors.ink, fontFamily: fonts.regular, fontSize: 17 },
  choiceLabelSelected: { fontFamily: fonts.bold },
  dot: { borderRadius: 10, height: 20, width: 20 },
  checkbox: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    minHeight: touchTarget,
  },
  box: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.ink,
    borderRadius: spacing.xs,
    borderWidth: 2,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  boxChecked: { backgroundColor: colors.ink },
  tick: { color: colors.onColor, fontSize: 18, fontWeight: "bold" },
  checkboxLabel: {
    color: colors.ink,
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 17,
    lineHeight: 23,
  },
  submit: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: colors.ink,
    borderRadius: spacing.sm,
    justifyContent: "center",
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
  },
  submitBusy: { opacity: 0.6 },
  submitLabel: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 18 },
  error: {
    color: colors.danger,
    fontFamily: fonts.medium,
    fontSize: 17,
    lineHeight: 23,
  },
  confirmation: {
    backgroundColor: colors.surface,
    borderRadius: spacing.sm,
    padding: spacing.md,
  },
  confirmationText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 23,
  },
  confirmationActions: { flexDirection: "row", gap: spacing.lg },
});
