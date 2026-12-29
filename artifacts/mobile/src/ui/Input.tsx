import { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps, type TextInputInstance } from 'react-native';
import { colors, fonts, radius, touch } from '../theme';
import { T } from './Text';

/** A labelled text field, with an optional hint and error under it. */
export const Field = forwardRef<TextInputInstance, TextInputProps & { label: string; hint?: string; error?: string | null }>(
  function Field({ label, hint, error, style, multiline, ...props }, ref) {
    const [focused, setFocused] = useState(false);
    return (
      <View style={styles.wrap}>
        <T variant="label">{label}</T>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.mutedForeground}
          multiline={multiline}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          {...props}
          style={[styles.input, multiline && styles.multiline, focused && styles.focused, !!error && styles.invalid, style]}
        />
        {error ? <T role="alert" variant="small" style={styles.error}>{error}</T> : hint ? <T variant="small">{hint}</T> : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  input: {
    minHeight: touch, borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10,
    fontFamily: fonts.regular, fontSize: 16, color: colors.foreground, backgroundColor: colors.card,
  },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  focused: { borderColor: colors.ring, borderWidth: 1.5 },
  invalid: { borderColor: colors.destructive },
  error: { color: colors.destructive },
});
