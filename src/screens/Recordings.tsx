import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { freeSpaceBytes } from '../recording/recorder';
import { Dialog, SectionLabel, SettingRow } from '../ui/components';
import { colors, font, fmtBytes, fmtDay, fmtTime, s } from '../ui/theme';
import { st as homeSt, TopBar } from './Home';
import { Screen } from '../ui/Screen';
import type { Recording } from '../types';

const LABEL: Record<Recording['status'], string> = {
  recording: '● Recording now',
  scheduled: 'Scheduled',
  done: 'Recorded',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export function RecordingsScreen() {
  const recordings = useApp((st) => st.recordings);
  const [selected, setSelected] = useState<Recording | null>(null);
  const sorted = useMemo(() => {
    const rank: Record<Recording['status'], number> = { recording: 0, scheduled: 1, done: 2, failed: 3, cancelled: 4 };
    return [...recordings].sort((a, b) =>
      rank[a.status] - rank[b.status] || (a.status === 'scheduled' ? a.start - b.start : b.start - a.start),
    );
  }, [recordings]);
  const free = freeSpaceBytes();

  return (
    <Screen>
      <TopBar title="Recordings" />
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(8) }}>
        {free > 0 ? `${fmtBytes(free)} free on this device. ` : ''}
        Recordings run while Daly IPTV is open (you can keep watching other channels). An HD hour uses about 1.5–3 GB, and each
        recording uses one of your provider’s connections.
      </Text>
      {!sorted.length && (
        <Text style={homeSt.welcomeSub}>
          Nothing recorded yet. In the Guide, hold OK (or long-press) on a show and choose Record, or pick “Record now” from a
          channel’s options.
        </Text>
      )}
      <FlatList
        data={sorted}
        keyExtractor={(r) => r.id}
        renderItem={({ item: r, index }) => (
          <View>
            {(index === 0 || sorted[index - 1].status !== r.status) && <SectionLabel text={LABEL[r.status]} />}
            <SettingRow
              preferred={index === 0}
              title={r.title}
              subtitle={`${r.channelName} · ${fmtDay(r.start)} ${fmtTime(r.start)}–${fmtTime(r.end)}${
                r.bytes ? ` · ${fmtBytes(r.bytes)}` : ''
              }${r.error ? ` · ${r.error}` : ''}`}
              onPress={() =>
                r.status === 'done' && r.file
                  ? store.navigate({ name: 'player', mode: 'recording', recordingId: r.id })
                  : setSelected(r)
              }
              onLongPress={() => setSelected(r)}
            />
          </View>
        )}
      />
      {selected && (
        <Dialog visible title={selected.title} onClose={() => setSelected(null)}>
          {selected.status === 'done' && selected.file && (
            <SettingRow
              preferred
              title="Play"
              onPress={() => {
                setSelected(null);
                store.navigate({ name: 'player', mode: 'recording', recordingId: selected.id });
              }}
            />
          )}
          {(selected.status === 'recording' || selected.status === 'scheduled') && (
            <SettingRow
              preferred
              title={selected.status === 'recording' ? 'Stop recording (keep what’s recorded)' : 'Cancel this recording'}
              onPress={() => {
                store.stopRecording(selected.id);
                setSelected(null);
              }}
            />
          )}
          <SettingRow
            title="Delete"
            subtitle="Removes it from the list and deletes the file"
            onPress={() => {
              store.deleteRecording(selected.id);
              setSelected(null);
            }}
          />
          <SettingRow title="Close" onPress={() => setSelected(null)} />
        </Dialog>
      )}
    </Screen>
  );
}
