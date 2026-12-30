/**
 * Rebuilds the list of GitHub owners that took part in GSoC, LFX and Outreachy.
 * Run `npm run program-history`, then review the diff of src/server/program-history.json.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = process.argv[2] ?? fileURLToPath(new URL('../src/server/program-history.json', import.meta.url));
const YEARS = [2022, 2023, 2024, 2025, 2026];

/** Reviewed GSoC aliases where the roster links to a project subdirectory. */
const GSOC_ALIASES = {
  'boa': 'boa-dev', 'cgal-project': 'cgal', 'criu': 'checkpoint-restore', 'cvat': 'cvat-ai',
  'django-software-foundation-8o': 'django', 'graphite': 'graphiteeditor', 'jabref-ev': 'jabref',
  'the-julia-language': 'julialang', 'the-libreswan-project': 'libreswan',
  'llvm-compiler-infrastructure': 'llvm', 'mixxx': 'mixxxdj', 'nixos-foundation': 'nixos',
  'openms-inc': 'openms', 'openrefine-j0': 'openrefine', 'oppia-foundation': 'oppia',
  'reactos-foundation': 'reactos', 'the-rust-foundation': 'rust-lang', 'stdlib': 'stdlib-js',
  'swift': 'swiftlang', 'tensorflow-d1': 'tensorflow', 'sw360': 'eclipse-sw360',
};

/** Names that are the same as the GitHub owner. */
const direct = names => Object.fromEntries(names.trim().split(/\s+/).map(name => [name, name]));

// Explicit project -> GitHub owner mappings. Avoid crediting umbrella members
// with every appearance of the parent and avoid fuzzy matches or personal repos.
const LFX = {
  'apicurio registry': 'apicurio', 'antrea': 'antrea-io', 'cartography': 'cartography-cncf',
  'chaos mesh': 'chaos-mesh', 'cloud native buildpacks': 'buildpacks', 'cortex': 'cortexproject',
  'envoy gateway': 'envoyproxy', 'flatcar container linux': 'flatcar', 'flux': 'fluxcd',
  'fluid': 'fluid-cloudnative', 'hami': 'project-hami', 'harbor': 'goharbor',
  'inspektor gadget': 'inspektor-gadget', 'jaeger': 'jaegertracing', 'karmada': 'karmada-io',
  'kcl': 'kcl-lang', 'kmesh': 'kmesh-net', 'knative functions': 'knative', 'konveyor ai': 'konveyor',
  'koordinator': 'koordinator-sh', 'krkn': 'krkn-chaos', 'k8sgpt': 'k8sgpt-ai',
  'litmuschaos': 'litmuschaos', 'lima': 'lima-vm', 'nats': 'nats-io',
  'opentelemetry': 'open-telemetry', 'oras': 'oras-project', 'pipecd': 'pipe-cd',
  'thanos': 'thanos-io', 'thanos compactor': 'thanos-io', 'tuf': 'theupdateframework',
  'the update framework (tuf)': 'theupdateframework',
  'vitess': 'vitessio', 'volcano': 'volcano-sh', 'wasmedge runtime': 'wasmedge',
  'cloudnativepg': 'cloudnative-pg', 'kubernetes': 'kubernetes', 'kube-burner': 'kube-burner',
  ...direct(`
    cilium cloudnative-pg coredns cri-o crossplane devfile in-toto istio kagent kgateway knative konveyor
    krkn-chaos kuadrant kubearmor kubeedge kubeflow kubescape kubestellar kubevela kubewarden kyverno linkerd
    meshery microcks opencost openeverest openkruise openyurt prometheus strimzi wasmedge
  `),
};
const OUTREACHY = {
  'asf': 'apache', 'cncf opentelemetry': 'open-telemetry', 'creative commons': 'creativecommons',
  'common workflow language': 'common-workflow-language', 'chris project': 'fnndsc',
  'eclipse adoptium': 'adoptium', 'eclipse vert.x': 'eclipse-vertx',
  'ersilia open source initiative': 'ersilia-os', 'galaxy community': 'galaxyproject',
  'humanitarian openstreetmap team': 'hotosm', 'llvm': 'llvm', 'matrix': 'matrix-org',
  'metal3': 'metal3-io', 'moja global': 'moja-global', 'networkx': 'networkx',
  'open information security foundation': 'oisf', 'palisadoes foundation': 'palisadoesfoundation',
  'public lab': 'publiclab', 'the rust project': 'rust-lang', 'wikimedia foundation': 'wikimedia',
  'zarr': 'zarr-developers',
  ...direct(`
    bioconductor bokeh camicroscope ceph chaoss conda-forge git gnome jupyterhub kernelci libreoffice
    mdanalysis nixos numfocus ocaml odk-x openrefine openstack oppia parsl qemu scikit-image servo systemd
    ushahidi wagtail
  `),
};

const index = {};

function add(owner, program, period, ref) {
  if (!owner || owner.includes('/')) return;
  const periods = (index[owner] ??= {})[program] ??= {};
  periods[period] ??= ref;
}

async function read(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.text();
}

async function addGsoc(year) {
  const orgs = JSON.parse(await read(`https://summerofcode.withgoogle.com/api/program/${year}/organizations/`));
  if (orgs.length < 100) throw new Error(`Incomplete GSoC roster for ${year}`);
  for (const { slug, source_code: source } of orgs) {
    const url = URL.canParse(source ?? '') ? new URL(source) : null;
    let [owner, ...rest] = (url?.pathname ?? '').replace(/^\/+|\/+$/g, '').toLowerCase().split('/');
    if (slug === 'python-software-foundation') owner = 'python';
    else if (url?.hostname !== 'github.com' || !/^[a-z0-9-]+$/.test(owner) || owner === 'search') continue;
    // One specific repository hosted by e.g. Google is insufficient evidence.
    else if (rest.join('/') && GSOC_ALIASES[slug] !== owner && owner.replaceAll('-', '') !== slug.replaceAll('-', '')) continue;
    add(owner, 'gsoc', String(year), slug);
  }
}

async function addOutreachy(year) {
  for (const month of [year === 2025 ? '06' : '05', '12']) {
    const cohort = `${year}-${month}`;
    const page = await read(`https://www.outreachy.org/alums/${cohort}/`);
    const names = [...page.matchAll(/<br>([^<\n]+) mentor\(s\):/gi)].map(match => match[1].trim().toLowerCase());
    if (!names.length) throw new Error(`Missing Outreachy cohort ${cohort}`);
    for (const name of names) add(OUTREACHY[name], 'outreachy', cohort, cohort);
  }
}

async function addLfx() {
  const roster = await read('https://raw.githubusercontent.com/cncf/mentoring/main/programs/README.md');
  const terms = new Set();
  let year, term, anchor;
  for (const line of roster.split(/\r?\n/)) {
    const heading = line.match(/^##### (.*)/)?.[1].trim();
    const newYear = line.trim().match(/^#### (\d{4})$/)?.[1];
    if (newYear) {
      year = Number(newYear);
      term = undefined;
    } else if (heading && YEARS.includes(year)) {
      anchor = heading.toLowerCase().replace(/[^\w -]/g, '').replaceAll(' ', '-');
      if (year === 2022 && heading.startsWith('Term 3:')) anchor += '-1';
      term = `${year} ${heading.replace(new RegExp(`^${year} `), '').split(':')[0]}`;
      terms.add(term);
    } else if (term && line.startsWith('|')) {
      const title = line.split('|')[1].trim().replace(/^\[+/, '').split(']')[0].replace(/^CNCF - /, '');
      add(LFX[title.split(/:| - /)[0].trim().toLowerCase()], 'lfx', term, anchor);
    }
  }
  if (terms.size !== 3 * YEARS.length) throw new Error('Unexpected CNCF term count');
}

/** One owner per line with sorted keys, so a refresh gives a readable diff. */
function format(value) {
  if (typeof value === 'string') return JSON.stringify(value);
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}: ${format(value[key])}`).join(', ')}}`;
}

for (const year of YEARS) {
  await addGsoc(year);
  await addOutreachy(year);
}
await addLfx();

const owners = Object.keys(index).sort();
await writeFile(output, `{\n${owners.map(owner => `  ${JSON.stringify(owner)}: ${format(index[owner])}`).join(',\n')}\n}\n`);
console.log(`Indexed ${owners.length} GitHub owners`);
