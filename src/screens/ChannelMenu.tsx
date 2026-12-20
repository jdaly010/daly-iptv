import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { canReplay } from '../core/catchup';
import { Dialog, SettingRow, SectionLabel, TextPrompt } from '../ui/components';
import { colors, font, fmtDay, fmtTime, s } from '../ui/theme';
import type { Channel, Program } from '../types';

/** Options for one channel: favorite, move, record, replay past shows. */
export function ChannelMenu({ channel, groupId, onClose }: { channel: Channel; groupId: string; onClose: () => void }) {
  const config = useApp((st) => st.config);
  useApp((st) => st.epgVersion);
  const [page, setPage] = useState<'main' | 'move' | 'replay'>('main');
  const [newGroup, setNewGroup] = useState(false);
  const isFav = config.favorites.includes(channel.key);
  const { now } = store.nowNext(channel);
  const past = useMemo(
    () =>
      store
        .programsFor(channel)
        .filter((p) => canReplay(channel, p))
        .reverse(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [channel.key],
  );

  if (newGroup) {
    return (
      <TextPrompt
        visible
        title="New group"
        label="Group name"
        initial=""
        onClose={() => setNewGroup(false)}
        onDone={(v) => {
          if (v.trim()) store.moveChannel(channel.key, v.trim());
          onClose();
        }}
      />
    );
  }

  return (
    <Dialog visible title={channel.name} onClose={onClose}>
      {page === 'main' && (
        <View>
          <SettingRow
            preferred
            title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
            onPress={() => {
              store.toggleFavorite(channel.key);
              onClose();
            }}
          />
          {store.recordingSupported && (
            <SettingRow
              title="Record now"
              subtitle={now ? `${now.title} · until ${fmtTime(now.end)}` : 'Records the next 60 minutes'}
              onPress={() => {
                const start = Date.now();
                store.scheduleRecording(channel, now?.title ?? channel.name, start, now ? now.end : start + 3600000);
                onClose();
              }}
            />
          )}
          {!!channel.catchup && (
            <SettingRow
              title="Watch a past show (catch-up)"
              subtitle={`Your provider keeps ${channel.catchup.days} day${channel.catchup.days === 1 ? '' : 's'} for this channel`}
              onPress={() => setPage('replay')}
            />
          )}
          <SettingRow title="Move to another group…" subtitle={`Now in “${store.groupTitle(channel.group)}”`} onPress={() => setPage('move')} />
          {config.channelOverrides[channel.key] != null && (
            <SettingRow
              title="Put back in its original group"
              onPress={() => {
                store.moveChannel(channel.key, null);
                onClose();
              }}
            />
          )}
          <Text style={{ color: colors.textDim, fontSize: font.small, marginTop: s(10) }}>
            From provider group “{channel.originalGroup}”{channel.matched ? ' · matched to your layout' : ''}
            {channel.backupUrl ? ' · backup stream available' : ''}
          </Text>
          <SettingRow title="Close" onPress={onClose} />
        </View>
      )}
      {page === 'move' && (
        <View>
          <SettingRow preferred title="+ New group…" onPress={() => setNewGroup(true)} />
          {store
            .getState()
            .groups.filter((g) => g.id !== channel.group)
            .map((g) => (
              <SettingRow
                key={g.id}
                title={g.title}
                subtitle={g.hidden ? 'Hidden group' : undefined}
                onPress={() => {
                  store.moveChannel(channel.key, g.id);
                  onClose();
                }}
              />
            ))}
        </View>
      )}
      {page === 'replay' && (
        <View>
          {!past.length && (
            <Text style={{ color: colors.textDim, fontSize: font.body }}>
              No past shows in the guide for this channel. Try refreshing, or check that the guide is loaded.
            </Text>
          )}
          {past.map((p: Program, i: number) => (
            <SettingRow
              key={`${p.start}`}
              preferred={i === 0}
              title={p.title}
              subtitle={`${fmtDay(p.start)} ${fmtTime(p.start)}–${fmtTime(p.end)}`}
              onPress={() => {
                onClose();
                store.navigate({ name: 'player', mode: 'catchup', channelKey: channel.key, groupId, program: p });
              }}
            />
          ))}
          <SectionLabel text="" />
          <SettingRow title="Back" onPress={() => setPage('main')} />
        </View>
      )}
    </Dialog>
  );
}
