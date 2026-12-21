import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../ui/AppText';
import { errText, newPlaylistId, store, useApp } from '../state/store';
import {
  Button,
  Dialog,
  Field,
  RadioRow,
  Row,
  SectionLabel,
  SettingRow,
  TextPrompt,
  ToggleRow,
} from '../ui/components';
import { colors, font, isTV, s } from '../ui/theme';
import { useBack } from '../ui/back';
import { Screen } from '../ui/Screen';
import { pickTextFile, shareTextFile } from '../ui/files';
import { st as homeSt, TopBar } from './Home';
import { ChannelMenu } from './ChannelMenu';
import { DEFAULT_USER_AGENT, LAYOUT_TEMPLATE_ID, PlaylistSource, type Channel } from '../types';

type Page = 'main' | 'account' | 'playlists' | 'lineup' | 'groups' | 'group' | 'guide' | 'recording' | 'share' | 'advanced';

const TITLES: Record<Page, string> = {
  main: 'Settings',
  account: 'Account & sync',
  playlists: 'Playlists',
  lineup: 'Channel lineup: streams + layout',
  groups: 'Groups & channels',
  group: 'Group',
  guide: 'TV guide (EPG)',
  recording: 'Recording',
  share: 'Share & back up',
  advanced: 'Advanced',
};

export function SettingsScreen() {
  const startPage = useApp((st) => (st.screen.name === 'settings' ? st.screen.page : undefined));
  const [page, setPage] = useState<Page>(startPage ?? 'main');
  const [groupId, setGroupId] = useState<string | null>(null);
  useBack(() => {
    if (page === 'main') return false;
    setPage(page === 'group' ? 'groups' : 'main');
    return true;
  });
  return (
    <Screen>
      <TopBar title={TITLES[page]} />
      <ScrollView contentContainerStyle={{ paddingBottom: s(40), maxWidth: 900, width: '100%', alignSelf: 'center' }}>
        {page !== 'main' && (
          <SettingRow title="‹ Back" onPress={() => setPage(page === 'group' ? 'groups' : 'main')} />
        )}
        {page === 'main' && <MainPage go={setPage} />}
        {page === 'account' && <AccountPage />}
        {page === 'playlists' && <PlaylistsPage />}
        {page === 'lineup' && <LineupPage />}
        {page === 'groups' && (
          <GroupsPage
            open={(id) => {
              setGroupId(id);
              setPage('group');
            }}
          />
        )}
        {page === 'group' && groupId && <GroupPage id={groupId} />}
        {page === 'guide' && <GuidePage />}
        {page === 'recording' && <RecordingPage />}
        {page === 'share' && <SharePage />}
        {page === 'advanced' && <AdvancedPage />}
      </ScrollView>
    </Screen>
  );
}

function MainPage({ go }: { go: (p: Page) => void }) {
  const config = useApp((st) => st.config);
  const groups = useApp((st) => st.groups);
  const loading = useApp((st) => st.loading);
  const { src, tplPlaylist, useLayout } = store.roles(config);
  const layout = useApp((st) => st.layout);
  const tplName = tplPlaylist?.name ?? (useLayout ? layout?.name ?? 'Shared layout' : 'none');
  const account = useApp((st) => st.account);
  return (
    <View>
      <SettingRow
        preferred
        title="Account & sync"
        subtitle={account ? `Signed in as ${account}` : 'Sign in to keep this setup the same on all your devices'}
        onPress={() => go('account')}
      />
      {store.recordingSupported && (
        <SettingRow title="Recordings" subtitle="Recorded and scheduled shows" onPress={() => store.navigate({ name: 'recordings' })} />
      )}
      <SettingRow title="Playlists" subtitle={`${config.playlists.length} added`} onPress={() => go('playlists')} />
      <SettingRow
        title="Channel lineup: streams + layout"
        subtitle={src ? `Streams from ${src.name} · Groups & order from ${tplName}` : 'Add a playlist first'}
        onPress={() => go('lineup')}
      />
      <SettingRow
        title="Groups & channels"
        subtitle={`${groups.length} groups · hide, rename, reorder, move channels`}
        onPress={() => go('groups')}
      />
      <SettingRow title="TV guide (EPG)" subtitle="Guide sources" onPress={() => go('guide')} />
      {store.recordingSupported && <SettingRow title="Recording" subtitle="Padding before/after shows" onPress={() => go('recording')} />}
      <SettingRow title="Share & back up" subtitle="Share your channel layout with family, back up settings" onPress={() => go('share')} />
      <SettingRow title="Advanced" subtitle="User agent, clear cache" onPress={() => go('advanced')} />
      <SettingRow
        title={loading ? 'Refreshing…' : 'Refresh channels & guide now'}
        subtitle="Also happens automatically every 6 hours"
        onPress={() => store.refresh()}
      />
    </View>
  );
}

function AccountPage() {
  const account = useApp((st) => st.account);
  const status = useApp((st) => st.syncStatus);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!store.syncAvailable) {
    return (
      <Text style={{ color: colors.textDim, fontSize: font.body }}>
        Sync isn’t switched on in this version of the app yet. It needs the free Firebase project described in the README
        (“Account sync”). Once it’s set up, sign-in appears here.
      </Text>
    );
  }
  if (account) {
    return (
      <View>
        <Text style={{ color: colors.text, fontSize: font.heading, fontWeight: '700', margin: s(6) }}>{account}</Text>
        <Text style={{ color: colors.textDim, fontSize: font.small, marginHorizontal: s(6), marginBottom: s(10) }}>
          {status || 'Connected'} · Playlists, logins, layout, groups, favorites and where you stopped in movies and shows stay the
          same on every device signed in to this account. Recordings stay on the device that made them.
        </Text>
        <SettingRow preferred title={busy ? 'Syncing…' : 'Sync now'} onPress={() => run(() => store.syncNow(), 'Up to date.')} />
        <SettingRow title="Sign out" subtitle="This device keeps its current setup" onPress={() => run(() => store.signOut())} />
        {!!msg && <Text style={{ color: colors.textDim, margin: s(6) }}>{msg}</Text>}
      </View>
    );
  }
  return (
    <View>
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(10) }}>
        One account keeps your playlists, layout, favorites and progress the same on your phone, tablet, PC and TV box. Each family
        member should make their own account.
      </Text>
      <Field label="Email" value={email} onChange={setEmail} placeholder="you@example.com" />
      <Field label="Password (6+ characters)" value={password} onChange={setPassword} secure />
      <Row style={{ gap: s(8), flexWrap: 'wrap', marginTop: s(4) }}>
        <Button
          label="Sign in"
          kind="primary"
          preferred
          disabled={busy || !email || !password}
          onPress={() => run(() => store.signIn(email, password))}
        />
        <Button
          label="Create account"
          disabled={busy || !email || password.length < 6}
          onPress={() => run(() => store.createAccount(email, password), 'Account created. This device’s setup is now saved to it.')}
        />
        <Button
          label="Forgot password"
          disabled={busy || !email}
          onPress={() => run(() => store.resetPassword(email), 'Check your email for a reset link.')}
        />
      </Row>
      <Text style={{ color: colors.textDim, fontSize: font.small, marginTop: s(10) }}>
        Signing in on a device replaces its settings with your account’s. Creating an account saves this device’s current setup to it.
      </Text>
      {busy && <Text style={{ color: colors.textDim, margin: s(6) }}>Working…</Text>}
      {!!msg && <Text style={{ color: colors.warn, margin: s(6) }}>{msg}</Text>}
    </View>
  );
}

function PlaylistsPage() {
  const config = useApp((st) => st.config);
  const [editing, setEditing] = useState<PlaylistSource | null>(null);
  const { src, tplPlaylist } = store.roles(config);
  return (
    <View>
      {config.playlists.map((p, i) => (
        <SettingRow
          key={p.id}
          preferred={i === 0}
          title={p.name}
          subtitle={`${p.type === 'xtream' ? 'Xtream Codes login' : 'M3U link'}${
            p.id === src?.id ? ' · streams' : ''
          }${p.id === tplPlaylist?.id ? ' · layout template' : ''}`}
          onPress={() => setEditing(p)}
        />
      ))}
      <SettingRow
        preferred={!config.playlists.length}
        title="+ Add playlist"
        subtitle="M3U link or Xtream Codes login from your provider"
        onPress={() =>
          setEditing({ id: newPlaylistId(), name: '', type: 'xtream', url: '', server: '', username: '', password: '', epgUrl: '' })
        }
      />
      <Text style={{ color: colors.textDim, fontSize: font.small, marginTop: s(12) }}>
        Tip: add both providers here, then go to Channel lineup to play streams from one while using the other’s groups and order.
      </Text>
      {editing && <PlaylistEditor initial={editing} isNew={!config.playlists.some((p) => p.id === editing.id)} onClose={() => setEditing(null)} />}
    </View>
  );
}

function PlaylistEditor({ initial, isNew, onClose }: { initial: PlaylistSource; isNew: boolean; onClose: () => void }) {
  const [p, setP] = useState<PlaylistSource>(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<PlaylistSource>) => setP((x) => ({ ...x, ...patch }));
  const valid =
    p.name.trim() && (p.type === 'm3u' ? /^https?:\/\//i.test(p.url.trim()) : p.server.trim() && p.username.trim() && p.password.trim());
  return (
    <Dialog visible title={isNew ? 'Add playlist' : `Edit ${initial.name}`} onClose={onClose} width={620}>
      <Field label="Name (e.g. “Old provider”)" value={p.name} onChange={(v) => set({ name: v })} />
      <Row style={{ gap: s(8), marginBottom: s(10) }}>
        <Button label="Xtream Codes" kind={p.type === 'xtream' ? 'primary' : 'normal'} onPress={() => set({ type: 'xtream' })} />
        <Button label="M3U link" kind={p.type === 'm3u' ? 'primary' : 'normal'} onPress={() => set({ type: 'm3u' })} />
      </Row>
      {p.type === 'm3u' ? (
        <Field label="M3U link" value={p.url} onChange={(v) => set({ url: v })} placeholder="http://…/get.php?…" />
      ) : (
        <>
          <Field label="Server" value={p.server} onChange={(v) => set({ server: v })} placeholder="http://example.com:8080" />
          <Field label="Username" value={p.username} onChange={(v) => set({ username: v })} />
          <Field label="Password" value={p.password} onChange={(v) => set({ password: v })} secure />
        </>
      )}
      <Field
        label={p.type === 'xtream' ? 'Guide (EPG) link — optional, found automatically' : 'Guide (EPG) link — optional'}
        value={p.epgUrl}
        onChange={(v) => set({ epgUrl: v })}
        placeholder="http://…/xmltv.php or .xml.gz"
      />
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(10) }}>
        Logins stay on this device only (and in backups you choose to make).
      </Text>
      <Row style={{ gap: s(8), justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {!isNew &&
          (confirmDelete ? (
            <Button
              label="Really delete?"
              kind="danger"
              onPress={() => {
                void store.deletePlaylist(p.id);
                onClose();
              }}
            />
          ) : (
            <Button label="Delete" kind="danger" onPress={() => setConfirmDelete(true)} />
          ))}
        <Button label="Cancel" onPress={onClose} />
        <Button
          label="Save"
          kind="primary"
          disabled={!valid}
          onPress={() => {
            void store.savePlaylist({ ...p, name: p.name.trim() });
            onClose();
          }}
        />
      </Row>
    </Dialog>
  );
}

function LineupPage() {
  const config = useApp((st) => st.config);
  const stats = useApp((st) => st.matchStats);
  const layout = useApp((st) => st.layout);
  const { src, tplPlaylist, useLayout } = store.roles(config);
  if (!config.playlists.length) return <Text style={homeSt.welcomeSub}>Add a playlist first.</Text>;
  return (
    <View>
      <SectionLabel text="Play streams from" />
      {config.playlists.map((p, i) => (
        <RadioRow
          key={p.id}
          title={p.name}
          checked={src?.id === p.id}
          onPress={() => void store.setRoles(p.id, config.templateId === p.id ? null : config.templateId)}
        />
      ))}
      <SectionLabel text="Use groups & channel order from" />
      <RadioRow
        title="None: keep this provider’s own groups"
        checked={!tplPlaylist && !useLayout}
        onPress={() => void store.setRoles(src?.id ?? null, null)}
      />
      {config.playlists
        .filter((p) => p.id !== src?.id)
        .map((p) => (
          <RadioRow
            key={p.id}
            title={p.name}
            subtitle="Its groups and order are applied to the streams above"
            checked={tplPlaylist?.id === p.id}
            onPress={() => void store.setRoles(src?.id ?? null, p.id)}
          />
        ))}
      {layout && (
        <RadioRow
          title={`Shared layout: ${layout.name}`}
          subtitle={`${layout.groups.length} groups · imported from a file or link`}
          checked={useLayout}
          onPress={() => void store.setRoles(src?.id ?? null, LAYOUT_TEMPLATE_ID)}
        />
      )}
      {!!stats && <Text style={{ color: colors.good, fontSize: font.small, margin: s(6) }}>{stats}</Text>}
      <SectionLabel text="Movies & shows from" />
      {config.playlists.map((p) => (
        <RadioRow
          key={p.id}
          title={p.name}
          subtitle={p.type === 'xtream' ? 'Uses the provider’s movie and series library' : 'Uses movie/series entries in the M3U'}
          checked={(store.vodPlaylist()?.id ?? '') === p.id}
          onPress={() => void store.updateConfig((c) => ({ ...c, vodSourceId: p.id }), 'none')}
        />
      ))}
      <SectionLabel text="Options" />
      <ToggleRow
        title="Hide channels that aren’t in the layout"
        subtitle="Otherwise they appear in “Other · …” groups at the end"
        value={config.hideUnmatched}
        onChange={(v) => void store.updateConfig((c) => ({ ...c, hideUnmatched: v }))}
      />
      <ToggleRow
        title="Use the layout provider’s stream as a backup"
        subtitle="If a channel won’t play, try the same channel from the other provider"
        value={config.useBackupStreams}
        onChange={(v) => void store.updateConfig((c) => ({ ...c, useBackupStreams: v }))}
      />
    </View>
  );
}

function GroupsPage({ open }: { open: (id: string) => void }) {
  const groups = useApp((st) => st.groups);
  const [confirmReset, setConfirmReset] = useState(false);
  const [keyword, setKeyword] = useState(false);
  return (
    <View>
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(8) }}>
        Select a group to hide, rename or move it, or to manage its channels. Tip: long-press (or hold OK on) a group in the
        channel list to hide it straight from there.
      </Text>
      <SettingRow
        title="Hide groups by word…"
        subtitle="E.g. “PL|”, “4K” or “Spanish”: hides every group whose name contains it"
        onPress={() => setKeyword(true)}
      />
      {groups.some((g) => g.hidden) && (
        <SettingRow
          title={`Show all hidden groups (${groups.filter((g) => g.hidden).length})`}
          onPress={() => store.showAllGroups()}
        />
      )}
      <TextPrompt
        visible={keyword}
        title="Hide groups by word"
        label="Hide every group containing"
        initial=""
        onClose={() => setKeyword(false)}
        onDone={(v) => {
          setKeyword(false);
          const w = v.trim().toLowerCase();
          if (!w) return;
          const n = store.hideGroupsMatching((t) => t.toLowerCase().includes(w));
          store.flash(n ? `Hid ${n} group${n === 1 ? '' : 's'}` : `No groups contain “${v.trim()}”`);
        }}
      />
      {groups.map((g, i) => (
        <SettingRow
          key={g.id}
          preferred={i === 0}
          title={`${g.title}${g.hidden ? '  (hidden)' : ''}`}
          subtitle={`${g.channels.length} channels${g.title !== g.id ? ` · originally “${g.id}”` : ''}`}
          onPress={() => open(g.id)}
        />
      ))}
      <SectionLabel text="" />
      <SettingRow
        title={confirmReset ? 'Press again to reset everything' : 'Reset all group & channel edits'}
        subtitle="Unhides, un-renames and un-moves everything"
        onPress={() => {
          if (confirmReset) {
            store.resetCustomizations();
            setConfirmReset(false);
          } else setConfirmReset(true);
        }}
      />
    </View>
  );
}

function GroupPage({ id }: { id: string }) {
  const groups = useApp((st) => st.groups);
  const g = groups.find((x) => x.id === id);
  const [rename, setRename] = useState(false);
  const [menuFor, setMenuFor] = useState<Channel | null>(null);
  if (!g) return <Text style={homeSt.welcomeSub}>This group no longer exists.</Text>;
  const pos = groups.indexOf(g) + 1;
  return (
    <View>
      <Text style={{ color: colors.text, fontSize: font.heading, fontWeight: '700', margin: s(6) }}>
        {g.title} <Text style={{ color: colors.textDim, fontSize: font.small }}>· position {pos} of {groups.length}</Text>
      </Text>
      <SettingRow preferred title={g.hidden ? 'Show this group' : 'Hide this group'} onPress={() => store.setGroupHidden(g.id, !g.hidden)} />
      <SettingRow title="Rename" subtitle={g.title} onPress={() => setRename(true)} />
      <SettingRow title="Move up" onPress={() => store.moveGroup(g.id, -1)} />
      <SettingRow title="Move down" onPress={() => store.moveGroup(g.id, 1)} />
      <SettingRow title="Move to top" onPress={() => store.moveGroup(g.id, 'top')} />
      <SectionLabel text="Channels — select one to favorite or move it" />
      {g.channels.map((c) => (
        <SettingRow
          key={c.key}
          title={c.name}
          subtitle={c.matched ? `Matched · from “${c.originalGroup}”` : `From “${c.originalGroup}”`}
          onPress={() => setMenuFor(c)}
        />
      ))}
      <TextPrompt
        visible={rename}
        title="Rename group"
        label="New name (leave empty to restore the original)"
        initial={g.title}
        onClose={() => setRename(false)}
        onDone={(v) => {
          store.renameGroup(g.id, v);
          setRename(false);
        }}
      />
      {menuFor && <ChannelMenu channel={menuFor} groupId={g.id} onClose={() => setMenuFor(null)} />}
    </View>
  );
}

function GuidePage() {
  const config = useApp((st) => st.config);
  const [adding, setAdding] = useState(false);
  return (
    <View>
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(8) }}>
        The guide is loaded automatically from your playlists (Xtream logins include one). Add more guide links here if some
        channels show “No information”. Guides from your old provider work too: channels are matched by ID and name.
      </Text>
      {config.extraEpgUrls.map((u) => (
        <SettingRow
          key={u}
          title={u}
          subtitle="Select to remove"
          onPress={() => void store.updateConfig((c) => ({ ...c, extraEpgUrls: c.extraEpgUrls.filter((x) => x !== u) }), 'none')}
        />
      ))}
      <SettingRow preferred title="+ Add guide link" subtitle="XMLTV .xml or .xml.gz" onPress={() => setAdding(true)} />
      <SettingRow title="Reload guide now" onPress={() => store.refresh()} />
      <TextPrompt
        visible={adding}
        title="Add guide link"
        label="XMLTV link"
        initial=""
        onClose={() => setAdding(false)}
        onDone={(v) => {
          setAdding(false);
          if (/^https?:\/\//i.test(v.trim()))
            void store.updateConfig((c) => ({ ...c, extraEpgUrls: [...c.extraEpgUrls, v.trim()] }), 'none').then(() => store.refresh());
        }}
      />
    </View>
  );
}

function RecordingPage() {
  const config = useApp((st) => st.config);
  const step = (key: 'recordPaddingBeforeMin' | 'recordPaddingAfterMin', d: number) =>
    void store.updateConfig((c) => ({ ...c, [key]: Math.max(0, Math.min(30, c[key] + d)) }), 'none');
  return (
    <View>
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(8) }}>
        Recordings are saved on this device and run while Daly IPTV is open. Shows often start late or run over, so a few
        minutes of padding is added.
      </Text>
      {(['recordPaddingBeforeMin', 'recordPaddingAfterMin'] as const).map((k, i) => (
        <Row key={k} style={{ gap: s(8), marginBottom: s(6) }}>
          <Text style={{ color: colors.text, fontSize: font.body, flex: 1 }}>
            {k === 'recordPaddingBeforeMin' ? 'Start early by' : 'Keep recording after'}: {config[k]} min
          </Text>
          <Button label="−" preferred={i === 0} onPress={() => step(k, -1)} />
          <Button label="+" onPress={() => step(k, 1)} />
        </Row>
      ))}
    </View>
  );
}

function SharePage() {
  const [prompt, setPrompt] = useState<null | 'layoutUrl' | 'layoutName' | 'restoreUrl'>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      store.flash(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View>
      <SectionLabel text="Your channel layout" />
      <Text style={{ color: colors.textDim, fontSize: font.small, marginBottom: s(8) }}>
        A layout is just your groups and channel order: no links, no logins. Family members with the same provider can import
        it and get your organization on top of their own subscription.
      </Text>
      <SettingRow
        preferred
        title="Share my layout"
        subtitle={isTV ? 'Easier from a phone or PC: TVs usually can’t share files' : 'Sends a small .json file'}
        onPress={() => setPrompt('layoutName')}
      />
      <SettingRow title="Use a layout from a link" subtitle="Paste a link to a layout file (e.g. a shared Drive/Dropbox direct link)" onPress={() => setPrompt('layoutUrl')} />
      {!isTV && (
        <SettingRow
          title="Use a layout from a file"
          onPress={() =>
            run(async () => {
              const text = await pickTextFile();
              if (text) await store.importLayoutText(text);
            })
          }
        />
      )}
      <SectionLabel text="Full backup (includes your logins)" />
      {!isTV && (
        <SettingRow
          title="Back up settings"
          subtitle="Playlists, logins, layout, favorites and edits. Keep it private."
          onPress={() => run(() => shareTextFile('daly-iptv-backup.json', store.exportSettings()))}
        />
      )}
      {!isTV && (
        <SettingRow
          title="Restore settings from a file"
          onPress={() =>
            run(async () => {
              const text = await pickTextFile();
              if (text) await store.importSettings(text);
            })
          }
        />
      )}
      <SettingRow title="Restore settings from a link" subtitle="Handy for setting up a TV box" onPress={() => setPrompt('restoreUrl')} />
      {busy && <Text style={{ color: colors.textDim, margin: s(6) }}>Working…</Text>}

      <TextPrompt
        visible={prompt === 'layoutName'}
        title="Name this layout"
        label="Layout name"
        initial="My layout"
        onClose={() => setPrompt(null)}
        onDone={(name) => {
          setPrompt(null);
          void run(() =>
            shareTextFile('daly-iptv-layout.json', JSON.stringify(store.currentLayout(name.trim() || 'Shared layout'), null, 1)),
          );
        }}
      />
      <TextPrompt
        visible={prompt === 'layoutUrl'}
        title="Use a layout from a link"
        label="Link to layout .json"
        initial=""
        onClose={() => setPrompt(null)}
        onDone={(url) => {
          setPrompt(null);
          void run(() => store.importLayoutUrl(url));
        }}
      />
      <TextPrompt
        visible={prompt === 'restoreUrl'}
        title="Restore settings from a link"
        label="Link to daly-iptv-backup.json"
        initial=""
        onClose={() => setPrompt(null)}
        onDone={(url) => {
          setPrompt(null);
          void run(async () => {
            await store.importSettingsUrl(url);
          });
        }}
      />
    </View>
  );
}

function AdvancedPage() {
  const config = useApp((st) => st.config);
  const [ua, setUa] = useState(false);
  return (
    <View>
      <SettingRow
        preferred
        title="User agent"
        subtitle={`${config.userAgent}\nSome providers only allow certain players. Change only if streams refuse to load.`}
        onPress={() => setUa(true)}
      />
      <SettingRow title="Reset user agent" subtitle={DEFAULT_USER_AGENT} onPress={() => void store.updateConfig((c) => ({ ...c, userAgent: DEFAULT_USER_AGENT }), 'none')} />
      <ToggleRow
        title="Picture-in-picture"
        subtitle="Keep watching in a small floating window when you switch to another app (phones and tablets)"
        value={config.pipEnabled}
        onChange={(v) => void store.updateConfig((c) => ({ ...c, pipEnabled: v }), 'none')}
      />
      <SettingRow title="Clear cached playlists & guide" subtitle="Downloads everything fresh" onPress={() => void store.clearAllCaches()} />
      <Text style={{ color: colors.textDim, fontSize: font.small, marginTop: s(12) }}>
        Daly IPTV is a player only: it doesn’t provide any channels. Each person needs their own subscription from their provider.
      </Text>
      <TextPrompt
        visible={ua}
        title="User agent"
        label="User agent"
        initial={config.userAgent}
        onClose={() => setUa(false)}
        onDone={(v) => {
          setUa(false);
          void store.updateConfig((c) => ({ ...c, userAgent: v.trim() || DEFAULT_USER_AGENT }), 'none');
        }}
      />
    </View>
  );
}
