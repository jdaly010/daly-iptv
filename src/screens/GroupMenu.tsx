import React, { useState } from 'react';
import { store } from '../state/store';
import { Dialog, SettingRow, TextPrompt } from '../ui/components';
import { FAVORITES_ID, UNMATCHED_PREFIX, type Group } from '../types';

/** "PL| SPORTOWE" → "PL|", "US: News" → "US:", "Other · GR| ..." → "GR|". */
export function groupPrefix(title: string): string | null {
  const t = title.startsWith(UNMATCHED_PREFIX) ? title.slice(UNMATCHED_PREFIX.length) : title;
  const m = /^\s*([A-Za-z]{2,4}\s*[|:])/.exec(t);
  return m ? m[1].replace(/\s+/g, '') : null;
}

/** Long-press (or hold OK) on a group: hide it, hide its whole country, rename, move. */
export function GroupMenu({ group, onClose }: { group: Group; onClose: () => void }) {
  const [rename, setRename] = useState(false);
  const prefix = groupPrefix(group.title);
  const isFav = group.id === FAVORITES_ID;

  if (rename) {
    return (
      <TextPrompt
        visible
        title="Rename group"
        label="New name (leave empty for the original)"
        initial={group.title}
        onClose={onClose}
        onDone={(v) => {
          store.renameGroup(group.id, v);
          onClose();
        }}
      />
    );
  }

  return (
    <Dialog visible title={group.title} onClose={onClose}>
      {!isFav && (
        <SettingRow
          preferred
          title="Hide this group"
          subtitle="Bring it back any time in Settings › Groups & channels"
          onPress={() => {
            store.setGroupHidden(group.id, true);
            store.flash(`Hid “${group.title}”`);
            onClose();
          }}
        />
      )}
      {!isFav && prefix && (
        <SettingRow
          title={`Hide all “${prefix}” groups`}
          subtitle={`Every group starting with ${prefix}`}
          onPress={() => {
            const n = store.hideGroupsMatching((title) => groupPrefix(title) === prefix);
            store.flash(`Hid ${n} “${prefix}” groups`);
            onClose();
          }}
        />
      )}
      {!isFav && group.id.startsWith(UNMATCHED_PREFIX) && (
        <SettingRow
          title="Hide everything not in my layout"
          subtitle="Hides all “Other · …” groups"
          onPress={() => {
            void store.updateConfig((c) => ({ ...c, hideUnmatched: true }));
            onClose();
          }}
        />
      )}
      {!isFav && <SettingRow title="Rename" onPress={() => setRename(true)} />}
      {!isFav && (
        <SettingRow
          title="Move to top"
          onPress={() => {
            store.moveGroup(group.id, 'top');
            onClose();
          }}
        />
      )}
      <SettingRow title="Close" onPress={onClose} />
    </Dialog>
  );
}
