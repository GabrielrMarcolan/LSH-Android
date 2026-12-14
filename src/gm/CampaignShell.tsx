import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGmCampaign } from '../store/gmCampaign';
import { Toast } from '../ui/Toast';
import { ScreenHeader } from '../ui/ScreenHeader';
import { spacing } from '../theme';
import { st } from './Shell';

/** A campaign screen: header, scrolling body and the Toast fed by the campaign store (the server's texts). The
 *  shared error is never cleared on unmount, only by a tap or the next screen's own dismissal. */
export function CampaignShell({ title, children, onBack }: { title: string; children: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const error = useGmCampaign((s) => s.error);
  const notice = useGmCampaign((s) => s.notice);
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={title} onBack={onBack ?? (() => router.back())} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useGmCampaign.getState().clearError(); useGmCampaign.getState().setNotice(null); }} />
    </View>
  );
}
