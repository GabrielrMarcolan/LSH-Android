import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { colors } from '../theme';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../notify/useRequireSession';
import { useGmCampaign } from '../store/gmCampaign';
import { CampaignShell } from '../gm/CampaignShell';
import { LoadState, st } from '../gm/Shell';

export default function AuditRoute() {
  const signedIn = useRequireSession('/audit');
  return signedIn ? <AuditScreen /> : null;
}

function AuditScreen() {
  const audit = useGmCampaign((s) => s.audit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useGmCampaign.getState().loadAudit().then(() => setLoadError(null), (e) => {
      if ((e as { code?: string })?.code === 'forbidden') useGmCampaign.setState({ auditAllowed: false });
      setLoadError((e as Error)?.message || 'Could not load the audit log.');
    });
  }, []);
  useFocusEffect(load);
  return (
    <CampaignShell title="AUDIT LOG">
      {audit === null ? <LoadState loadError={loadError} retry={load} what="THE AUDIT LOG" />
        : audit.lines.length === 0 ? <Text style={st.muted}>No audit records found.</Text>
          : audit.lines.map((l, i) => <Text key={i} style={[st.muted, { color: colors.text }]}>{l}</Text>)}
    </CampaignShell>
  );
}
