import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import { apiUrl, authHeaders } from '../../lib/api';
import { colors } from '../../theme';

/**
 * A study-book image from /api/study-images/<name>. The API answers only requests that carry the app's
 * X-Client header, so SVGs are fetched with it and drawn from their text (SvgUri sends no headers).
 */
export function StudyImage({ name, alt, ratio = 16 / 9, fit = 'contain', style }: {
  name: string; alt: string; ratio?: number; fit?: 'contain' | 'cover'; style?: StyleProp<ViewStyle>;
}) {
  const uri = apiUrl(`/api/study-images/${name}`);
  const svg = name.endsWith('.svg');
  const xml = useQuery({
    queryKey: ['study-image', name],
    enabled: svg,
    staleTime: Infinity,
    queryFn: async () => {
      const res = await fetch(uri, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Image ${res.status}`);
      return res.text();
    },
  });
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={alt} style={[s.box, { aspectRatio: ratio }, style]}>
      {svg
        ? xml.data ? <SvgXml xml={xml.data} width="100%" height="100%" /> : null
        : <Image source={{ uri, headers: authHeaders() }} resizeMode={fit} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

const s = StyleSheet.create({
  box: { width: '100%', overflow: 'hidden', backgroundColor: colors.secondary },
});
