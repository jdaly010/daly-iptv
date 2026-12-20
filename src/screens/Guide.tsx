import React, { useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { canReplay } from '../core/catchup';
import { Button, Dialog, Focusable, Logo, Row, SettingRow } from '../ui/components';
import { colors, font, fmtDay, fmtTime, isTV, s } from '../ui/theme';
import { useRemote } from '../ui/remote';
import { Screen } from '../ui/Screen';
import { st as homeSt, TopBar, useNow } from './Home';
import type { Channel, Group, Program } from '../types';

const HALF_HOUR = 30 * 60000;

interface Cell {
  from: number;
  to: number;
  program?: Program;
}

function buildCells(programs: Program[], start: number, end: number): Cell[] {
  const cells: Cell[] = [];
  let cursor = start;
  for (const p of programs) {
    if (p.end <= start || p.start >= end) continue;
    const from = Math.max(p.start, start);
    const to = Math.min(p.end, end);
    if (from - cursor > 60000) cells.push({ from: cursor, to: from });
    if (to > from) cells.push({ from: Math.max(from, cursor), to, program: p });
    cursor = Math.max(cursor, to);
  }
  if (end - cursor > 60000 || !cells.length) cells.push({ from: cursor, to: end });
  return cells.filter((c) => c.to > c.from);
}

interface Focused {
  channel: Channel;
  program?: Program;
  first: boolean;
  last: boolean;
}

export function GuideScreen() {
  const groupsAll = useApp((st) => st.groups);
  const config = useApp((st) => st.config);
  useApp((st) => st.epgVersion);
  useApp((st) => st.recordings);
  const groups: Group[] = useMemo(() => store.visibleGroups(), [groupsAll, config]);
  const [groupId, setGroupId] = useState<string | null>(config.lastGroupId);
  const lastKey = config.lastChannelKey;
  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  const now = useNow();
  const { width } = useWindowDimensions();
  const windowLen = (width >= 1100 ? 6 : width >= 700 ? 4 : 3) * HALF_HOUR;
  const [start, setStart] = useState(() => Math.floor(Date.now() / HALF_HOUR) * HALF_HOUR);
  const end = start + windowLen;
  const [gridWidth, setGridWidth] = useState(0);
  const [focused, setFocused] = useState<Focused | null>(null);
  const focusRef = useRef<Focused | null>(null);
  const [menu, setMenu] = useState<{ channel: Channel; program?: Program } | null>(null);
  const nameW = width >= 700 ? s(200) : s(110);

  useRemote((k) => {
    const f = focusRef.current;
    if (!f || menu) return;
    if (k === 'left' && f.first) setStart((x) => x - HALF_HOUR);
    if (k === 'right' && f.last) setStart((x) => x + HALF_HOUR);
  });

  const open = (c: Channel, p?: Program) => {
    if (!group) return;
    if (p && p.end <= now && canReplay(c, p)) {
      store.navigate({ name: 'player', mode: 'catchup', channelKey: c.key, groupId: group.id, program: p });
    } else if (p && p.start > now) {
      setMenu({ channel: c, program: p });
    } else {
      store.navigate({ name: 'player', mode: 'live', channelKey: c.key, groupId: group.id });
    }
  };

  const marks: number[] = [];
  for (let t = start; t < end; t += HALF_HOUR) marks.push(t);

  const renderRow = ({ item: c, index }: { item: Channel; index: number }) => {
    const cells = buildCells(store.programsFor(c), start, end);
    return (
      <Row style={st.row}>
        <Row style={[st.nameCell, { width: nameW }]}>
          <Logo uri={c.logo} size={s(30)} name={c.name} />
          <Text style={st.name} numberOfLines={2}>
            {c.name}
          </Text>
        </Row>
        <View style={{ flex: 1, flexDirection: 'row', height: '100%' }}>
          {gridWidth > 0 &&
            cells.map((cell, i) => {
              const w = (gridWidth * (cell.to - cell.from)) / windowLen;
              const p = cell.program;
              const live = !!p && p.start <= now && p.end > now;
              const replay = !!p && p.end <= now && canReplay(c, p);
              const rec = p ? store.isScheduled(c, p) : undefined;
              return (
                <Focusable
                  key={`${cell.from}`}
                  preferred={
                    isTV &&
                    !focusRef.current &&
                    (group?.channels.some((x) => x.key === lastKey) ? c.key === lastKey : index === 0) &&
                    (live || (i === 0 && !cells.some((x) => x.program && x.program.start <= now && x.program.end > now)))
                  }
                  onPress={() => open(c, p)}
                  onLongPress={() => setMenu({ channel: c, program: p })}
                  onFocus={() => {
                    const f = { channel: c, program: p, first: i === 0, last: i === cells.length - 1 };
                    focusRef.current = f;
                    setFocused(f);
                  }}
                  style={[st.cell, { width: Math.max(4, w - 3) }, live && st.liveCell, !p && st.emptyCell]}
                >
                  {(f) => (
                    <Text style={[st.cellText, f && { color: '#fff' }, !p && { color: colors.textDim }]} numberOfLines={2}>
                      {rec ? '● ' : ''}
                      {replay ? '⟲ ' : ''}
                      {p ? p.title : 'No information'}
                    </Text>
                  )}
                </Focusable>
              );
            })}
        </View>
      </Row>
    );
  };

  const fp = focused?.program;
  return (
    <Screen>
      <TopBar title="Guide" />
      <ScrollView horizontal style={{ flexGrow: 0, marginBottom: s(8) }} showsHorizontalScrollIndicator={false}>
        {groups.map((g) => (
          <Focusable key={g.id} selected={g.id === group?.id} onPress={() => setGroupId(g.id)} style={homeSt.groupChip}>
            {(f) => <Text style={[homeSt.groupText, f && { color: '#fff' }]}>{g.title}</Text>}
          </Focusable>
        ))}
      </ScrollView>

      <View style={st.details}>
        {focused ? (
          <>
            <Text style={st.detailTitle} numberOfLines={1}>
              {fp ? fp.title : focused.channel.name}
            </Text>
            <Text style={st.detailMeta} numberOfLines={1}>
              {focused.channel.name}
              {fp ? `  ·  ${fmtDay(fp.start)} ${fmtTime(fp.start)}–${fmtTime(fp.end)}` : ''}
              {fp && fp.end <= now && canReplay(focused.channel, fp) ? '  ·  Catch-up available' : ''}
            </Text>
            {!!fp?.desc && (
              <Text style={st.detailDesc} numberOfLines={2}>
                {fp.desc}
              </Text>
            )}
          </>
        ) : (
          <Text style={st.detailMeta}>
            {isTV ? 'Use ◀ ▶ past the edge to move through time. Hold OK for record options.' : 'Tap a show to watch. Long-press for record options.'}
          </Text>
        )}
      </View>

      <Row style={{ gap: s(6), marginBottom: s(6) }}>
        <Button label="◀ Earlier" onPress={() => setStart((x) => x - HALF_HOUR)} style={st.timeBtn} />
        <Button label="Now" onPress={() => setStart(Math.floor(Date.now() / HALF_HOUR) * HALF_HOUR)} style={st.timeBtn} />
        <Button label="Later ▶" onPress={() => setStart((x) => x + HALF_HOUR)} style={st.timeBtn} />
      </Row>
      <Row style={{ marginBottom: s(4) }}>
        <View style={{ width: nameW }} />
        <View style={{ flex: 1, height: s(22) }} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
          {gridWidth > 0 &&
            marks.map((t) => (
              <Text key={t} style={[st.mark, { left: ((t - start) / windowLen) * gridWidth }]}>
                {t === marks[0] ? `${fmtDay(t)} ` : ''}
                {fmtTime(t)}
              </Text>
            ))}
          {now >= start && now < end && gridWidth > 0 && (
            <View style={[st.nowLine, { left: ((now - start) / windowLen) * gridWidth }]} />
          )}
        </View>
      </Row>

      {group ? (
        <FlatList
          data={group.channels}
          keyExtractor={(c) => c.key}
          renderItem={renderRow}
          extraData={`${start}-${gridWidth}-${now}`}
          initialNumToRender={10}
          windowSize={5}
          initialScrollIndex={Math.max(0, (group?.channels.findIndex((x) => x.key === lastKey) ?? 0) - 2)}
          getItemLayout={(_d, i) => ({ length: s(54) + 3, offset: (s(54) + 3) * i, index: i })}
        />
      ) : (
        <Text style={homeSt.welcomeSub}>No channels loaded yet.</Text>
      )}

      {menu && (
        <ProgramMenu
          channel={menu.channel}
          program={menu.program}
          groupId={group?.id ?? ''}
          onClose={() => setMenu(null)}
        />
      )}
    </Screen>
  );
}

function ProgramMenu({
  channel,
  program,
  groupId,
  onClose,
}: {
  channel: Channel;
  program?: Program;
  groupId: string;
  onClose: () => void;
}) {
  const now = Date.now();
  const rec = program ? store.isScheduled(channel, program) : undefined;
  const future = !!program && program.end > now;
  return (
    <Dialog visible title={program ? program.title : channel.name} onClose={onClose}>
      {program && (
        <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(10) }}>
          {channel.name} · {fmtDay(program.start)} {fmtTime(program.start)}–{fmtTime(program.end)}
          {program.desc ? `\n\n${program.desc}` : ''}
        </Text>
      )}
      <SettingRow
        preferred
        title="Watch channel live"
        onPress={() => {
          onClose();
          store.navigate({ name: 'player', mode: 'live', channelKey: channel.key, groupId });
        }}
      />
      {program && program.end <= now && canReplay(channel, program) && (
        <SettingRow
          title="Watch this show (catch-up)"
          onPress={() => {
            onClose();
            store.navigate({ name: 'player', mode: 'catchup', channelKey: channel.key, groupId, program });
          }}
        />
      )}
      {program && future && store.recordingSupported && !rec && (
        <SettingRow
          title={program.start <= now ? 'Record the rest of this show' : 'Record this show'}
          subtitle="Keep Daly IPTV open (it can play other channels) while it records"
          onPress={() => {
            store.scheduleRecording(channel, program.title, Math.max(program.start, now), program.end);
            onClose();
          }}
        />
      )}
      {rec && (
        <SettingRow
          title={rec.status === 'recording' ? 'Stop recording' : 'Cancel scheduled recording'}
          onPress={() => {
            store.stopRecording(rec.id);
            onClose();
          }}
        />
      )}
      <SettingRow title="Close" onPress={onClose} />
    </Dialog>
  );
}

const st = StyleSheet.create({
  row: { height: s(54), marginBottom: 3, alignItems: 'stretch' },
  nameCell: { paddingRight: s(8), gap: s(6) },
  name: { color: colors.text, fontSize: font.small, fontWeight: '600', flex: 1 },
  cell: {
    marginRight: 3,
    backgroundColor: colors.panel,
    justifyContent: 'center',
    paddingHorizontal: s(6),
    overflow: 'hidden',
    borderRadius: 6,
  },
  liveCell: { backgroundColor: colors.panelAlt },
  emptyCell: { backgroundColor: '#12171e' },
  cellText: { color: colors.text, fontSize: font.small },
  details: { minHeight: s(70), backgroundColor: colors.panel, borderRadius: 10, padding: s(10), marginBottom: s(8) },
  detailTitle: { color: colors.text, fontSize: font.heading, fontWeight: '700' },
  detailMeta: { color: colors.textDim, fontSize: font.small, marginTop: 2 },
  detailDesc: { color: colors.text, fontSize: font.small, marginTop: 4 },
  mark: { position: 'absolute', color: colors.textDim, fontSize: font.tiny, top: 2 },
  nowLine: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.live },
  timeBtn: { paddingHorizontal: s(12), paddingVertical: s(4) },
});
