// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// The search of the dashboard (Ctrl+/): jump to any page, tab or setting by name or by what it is about. The index is built from the
// menu (lib/nav.ts) plus the tabs and settings pages, so a new page that is in the menu can be found without further work.
import { L, t, tIn } from './i18n.ts';
import { NAV, SETTINGS_PAGES, visiblePages } from './nav.ts';

export type SearchEntry = { label: string; group: string; href: string; keywords: string; lists: string[][] };

// What a page is about, in words people type (not always the words of its name). Both lists are always searched, whatever
// language the dashboard is in: somebody who works in English still types "schijf" now and then, and the other way round.
const KEYWORDS_NL: Record<string, string> = {
  '/': 'dashboard home cpu geheugen ram netwerkverkeer',
  '/storage/': 'opslag schijven pool smart sync scrub parity pariteit snapraid status quarantaine slapen spindown stand-by',
  '/storage/#schijven': 'disk schijf toevoegen verwijderen vervangen formatteren datadisk pariteitsdisk pool aanmaken mounten',
  '/storage/#instellingen': 'schijf instellingen slaapstand spindown zelftest smart temperatuur serienummer',
  '/storage/#extra': 'extra pool aparte pool ssd raid1 raid0 docker vm opslag',
  '/storage/#cache': 'cache mover ssd schrijfcache verplaatsen nvme',
  '/storage/#onderhoud': 'integriteit onderhoud scrub schema nachtelijk sync controle bitrot',
  '/shares/': 'smb nfs samba netwerkmap delen share map gast smb-gebruikers smb-groepen groep groepen',
  '/capacity/': 'quota vol schijfruimte limiet gebruik',
  '/shares/directory/': 'active directory ad windows domein domeincontroller lid worden kantoor',
  '/protection/': 'gegevensbescherming backup back-up beschermen kopie pariteit replicatie wat gebruik ik waarvoor',
  '/snapshots/': 'snapshot terugzetten vorige versie ransomware verwijderen meerdere selecteren',
  '/backups/replication/': 'replicatie tweede nas snapshots versturen kopie op afstand tweede kopie ander gebouw',
  '/backups/rsync/': 'rsync backup back-up synchroniseren taak',
  '/backups/cloud/': 'cloud sync s3 dropbox google drive backup',
  '/docker/': 'docker containers stacks app store dockge apps installeren',
  '/vms/': 'vm virtuele machine libvirt windows linux console',
  '/credentials/users/': 'gebruikers accounts rollen wachtwoord toevoegen verwijderen',
  '/settings/': 'account wachtwoord 2fa totp tweestapsverificatie profiel',
  '/settings/system/': 'tijdzone hostname naam tijd ntp taal',
  '/settings/network/': 'ip adres dns gateway dhcp netwerkkaart',
  '/settings/access/': 'toegang certificaat https tls domein clientcertificaat toegestane netwerken admin-kanaal dashboardpoort poort ssh webterminal sessieduur let\'s encrypt',
  '/settings/firewall/': 'firewall poorten regels nfs smb ssh containers luisteren toestaan weigeren beveiliging',
  '/settings/api-keys/': 'api-sleutels sleutel token script uitlezen monitoring home assistant grafana',
  '/settings/notifications/': 'meldingen notificaties ntfy discord telegram webhook home assistant gotify e-mail mail waarschuwingen',
  '/services/': 'services diensten samba nfs smb systemd herstarten stoppen starten',
  '/shell/': 'terminal shell console opdrachtregel command line ssh bash',
  '/updates/': 'updates bijwerken apt beveiliging herstart versie sharvara',
  '/gpu/': 'gpu transcoding intel nvidia amd videokaart driver',
  '/ups/': 'ups noodstroom accu stroomuitval nut',
  '/plugins/': 'plugins geïnstalleerd uitbreiding verwijderen',
  '/plugins/#catalogus': 'catalogus plugin installeren toevoegen bestand shplugin',
  '/docker/#winkel': 'appwinkel installeren toevoegen sjabloon nieuwe app',
  '/docker/#updates': 'apps bijwerken update container image versie',
  '/docker/#beheer': 'docker opslag verplaatsen appdata opschonen onderhoud images',
  '/reporting/': 'rapportage grafieken geschiedenis verloop trend temperatuur belasting schijf-i/o netwerkverkeer week',
  '/logs/': 'logboek logs journal fouten audit',
  '/admin/': 'admin schijf formatteren clientcertificaten apparaten gpu driver',
};

const KEYWORDS_EN: Record<string, string> = {
  '/': 'dashboard home overview cpu memory ram network traffic',
  '/storage/': 'storage disks pool smart sync scrub parity snapraid status quarantine sleep spindown standby',
  '/storage/#schijven': 'disk add remove replace format data disk parity disk create pool mount',
  '/storage/#instellingen': 'disk settings spin down sleep standby self-test smart temperature serial',
  '/storage/#extra': 'extra pool separate pool ssd raid1 raid0 docker vm storage',
  '/storage/#cache': 'cache mover ssd write cache move nvme',
  '/storage/#onderhoud': 'integrity maintenance scrub schedule nightly sync check bitrot',
  '/shares/': 'smb nfs samba network folder share folder guest sharing smb users smb groups group groups',
  '/capacity/': 'quota full disk space limit usage',
  '/shares/directory/': 'active directory ad windows domain domain controller join office',
  '/protection/': 'protection backup protect copy parity replication what do i use for what',
  '/snapshots/': 'snapshot restore ransomware previous version delete several select',
  '/backups/replication/': 'replication second nas snapshots send remote copy second copy other building',
  '/backups/rsync/': 'rsync backup synchronise task',
  '/backups/cloud/': 'cloud sync s3 dropbox google drive backup',
  '/docker/': 'docker containers stacks app store dockge apps install',
  '/vms/': 'vm virtual machine libvirt windows linux console',
  '/credentials/users/': 'users accounts roles password add remove',
  '/settings/': 'account password 2fa totp two-step verification profile language',
  '/settings/system/': 'timezone hostname name time ntp language',
  '/settings/network/': 'ip address dns gateway dhcp network card bridge',
  '/settings/access/': 'access certificate https tls domain client certificate allowed networks admin channel dashboard port ssh web terminal session duration let\'s encrypt',
  '/settings/firewall/': 'firewall ports rules nfs smb ssh containers listening allow deny security',
  '/settings/api-keys/': 'api keys key token script read monitoring home assistant grafana',
  '/settings/notifications/': 'notifications alerts ntfy discord telegram webhook home assistant gotify email mail warnings',
  '/services/': 'services samba nfs smb systemd restart stop start',
  '/shell/': 'terminal shell console command line ssh bash',
  '/updates/': 'updates upgrade apt security reboot version sharvara',
  '/gpu/': 'gpu transcoding intel nvidia amd video card driver',
  '/ups/': 'ups emergency power battery power failure nut',
  '/plugins/': 'plugins installed extension remove',
  '/plugins/#catalogus': 'catalog plugin install add file shplugin',
  '/docker/#winkel': 'app store install add template new app',
  '/docker/#updates': 'update apps container image version upgrade',
  '/docker/#beheer': 'docker storage move appdata cleanup prune maintenance images',
  '/reporting/': 'reporting graphs history trend temperature load disk i/o network traffic week',
  '/logs/': 'log logs journal errors audit',
  '/admin/': 'admin format disk client certificates devices gpu driver',
};

const STORAGE_TABS: { id: string; label: string; adminOnly: boolean }[] = [
  { id: '', label: L('Overview'), adminOnly: false },
  { id: 'schijven', label: L('Disks & array'), adminOnly: true },
  { id: 'instellingen', label: L('Disk settings'), adminOnly: true },
  { id: 'extra', label: L('Extra pools'), adminOnly: true },
  { id: 'cache', label: L('Cache & Mover'), adminOnly: true },
  { id: 'onderhoud', label: L('Integrity & maintenance'), adminOnly: true },
];

/** What a search matches besides the visible label: the words of both lists, and the label and group in both languages. */
function hidden(href: string, label: string, group: string): { keywords: string; lists: string[][] } {
  const both = (k: string) => `${tIn('en', k)} ${tIn('nl', k)}`;
  const lists = [KEYWORDS_EN[href] ?? '', KEYWORDS_NL[href] ?? ''].map((l) => norm(l).split(/\s+/).filter(Boolean));
  return { keywords: `${KEYWORDS_EN[href] ?? ''} ${KEYWORDS_NL[href] ?? ''} ${both(label)} ${both(group)}`, lists };
}

/** Everything that can be found, for this role, in the language that is on. Call it when the language is known (not at import). */
export function searchIndex(isAdmin: boolean): SearchEntry[] {
  const out: SearchEntry[] = [];
  const add = (label: string, group: string, href: string) => out.push({ label: t(label), group: t(group), href, ...hidden(href, label, group) }); // i18n-dynamic
  for (const section of NAV) {
    for (const page of visiblePages(section.pages, isAdmin)) {
      if (page.href === '/storage/' || page.href === '/settings/') continue; // their tabs / pages are listed below
      add(page.label, section.label, page.href);
    }
  }
  for (const tab of STORAGE_TABS) {
    if (tab.adminOnly && !isAdmin) continue;
    add(tab.label, 'Storage', tab.id ? `/storage/#${tab.id}` : '/storage/');
  }
  if (isAdmin) add('Catalog', 'Plugins', '/plugins/#catalogus');
  add('App store', 'Apps', '/docker/#winkel');
  if (isAdmin) add('App updates', 'Apps', '/docker/#updates');
  if (isAdmin) add('Docker storage', 'Apps', '/docker/#beheer');
  for (const page of visiblePages(SETTINGS_PAGES, isAdmin)) {
    out.push({ label: t(page.label), group: `${t('System')} › ${t('Settings')}`, href: page.href, ...hidden(page.href, page.label, 'Settings') }); // i18n-dynamic
  }
  return out;
}

/** The pages that installed plugins add. They are only known at run time, so the caller passes them in. */
export function pluginPageEntries(pages: { id: string; title: string; name: string }[]): SearchEntry[] {
  return pages.map((p) => ({
    label: p.title, group: `${t('System')} › ${t('Plugins')}`, href: `/plugin/?id=${encodeURIComponent(p.id)}`,
    keywords: `${p.name} plugin`, lists: [[], []],
  }));
}

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** The entries that match the query, best first: a name that starts with it, then one that contains it, then the keywords. */
export function search(entries: SearchEntry[], query: string, limit = 8): SearchEntry[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { e: SearchEntry; score: number }[] = [];
  for (const e of entries) {
    const label = norm(e.label);
    const hay = `${label} ${norm(e.group)} ${norm(e.keywords)}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    for (const w of words) {
      if (label.startsWith(w)) score += 6;
      else if (label.split(/[\s&]+/).some((t) => t.startsWith(w))) score += 4;
      else if (label.includes(w)) score += 3;
      else {
        // a keyword that is listed early says more about the page than one at the end of a long list
        // the position in the list of either language: the words of one language must not push down those of the other
        const idx = Math.min(...e.lists.map((l) => (l.indexOf(w) >= 0 ? l.indexOf(w) : Infinity)));
        score += Number.isFinite(idx) ? 2 + (10 - Math.min(idx, 10)) / 20 : 1;
      }
    }
    scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.e);
}
