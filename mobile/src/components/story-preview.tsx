import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { nightColors as colors, fonts } from '../theme';

/**
 * Full-screen preview, close to how readers will see the story:
 * one segment per screen, progress bars on top, tap right for next and left for back.
 */
export function StoryPreview({
  visible,
  onClose,
  title,
  coverColor,
  segments,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  coverColor: string;
  segments: string[];
}) {
  const [i, setI] = useState(0);
  const index = Math.min(i, Math.max(segments.length - 1, 0));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => setI(0)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.night, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {(segments.length ? segments : ['']).map((_, k) => (
            <View
              key={k}
              style={{
                flex: 1,
                height: 3,
                borderRadius: 2,
                backgroundColor: k <= index && segments.length ? colors.ember : 'rgba(255,255,255,0.25)',
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: coverColor, borderWidth: 2, borderColor: colors.ember }} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.surface }}>
            {title || 'Untitled'}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close preview" onPress={onClose} hitSlop={12}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 22, color: colors.surface }}>×</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.regular, fontSize: 24, lineHeight: 36, color: colors.surface }}>
            {segments[index] ?? 'No segments yet.'}
          </Text>
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row' }}>
            <Pressable accessibilityLabel="Previous segment" style={{ flex: 1 }} onPress={() => setI(Math.max(0, index - 1))} />
            <Pressable
              accessibilityLabel="Next segment"
              style={{ flex: 2 }}
              onPress={() => (index >= segments.length - 1 ? onClose() : setI(index + 1))}
            />
          </View>
        </View>
        <Text style={{ textAlign: 'center', fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
          {segments.length ? `${index + 1} of ${segments.length}` : ''}
        </Text>
      </SafeAreaView>
    </Modal>
  );
}
