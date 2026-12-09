const ENDPOINT = 'https://api.linear.app/graphql';
const KEYS = 'anchortab.linearKeys';
const canStore = () => !!globalThis.chrome?.storage?.local;

const ISSUE = `query Issue($id: String!) {
  issue(id: $id) {
    id
    identifier
    title
    state { id name type color }
    team { states { nodes { id name type color position } } }
  }
}`;

const UPDATE = `mutation SetState($id: String!, $stateId: String!) {
  issueUpdate(id: $id, input: { stateId: $stateId }) { success issue { state { id name type color } } }
}`;

async function gql(key, query, variables) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: key },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.errors) throw new Error(json.errors?.[0]?.message || `Linear returned ${res.status}`);
  return json.data;
}

export const linearAvailable = canStore;

export async function getKeys() {
  if (!canStore()) return {};
  return (await chrome.storage.local.get(KEYS))[KEYS] ?? {};
}

export async function connect(key) {
  const data = await gql(key.trim(), 'query { viewer { organization { urlKey } } }');
  const workspace = data.viewer.organization.urlKey;
  const keys = await getKeys();
  await chrome.storage.local.set({ [KEYS]: { ...keys, [workspace]: key.trim() } });
  return workspace;
}

export async function disconnect(workspace) {
  const keys = await getKeys();
  delete keys[workspace];
  await chrome.storage.local.set({ [KEYS]: keys });
}

export const fetchIssue = (key, id) => gql(key, ISSUE, { id }).then((d) => d.issue);
export const setIssueState = (key, id, stateId) => gql(key, UPDATE, { id, stateId }).then((d) => d.issueUpdate.issue.state);
