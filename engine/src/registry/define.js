// Parameter definition helpers. Definitions only: no simulation logic lives here.
//
// Signature for every helper: (name, label, unit, initial, min, max, description, dependencies, update)
//   dependencies: space-separated parameter ids; a bare name refers to the same domain.
//   update:       which system changes it, and how.

export const KINDS = {
  stock: { control: 'indirect', observable: true },
  flow: { control: 'indirect', observable: true },
  rate: { control: 'indirect', observable: true },
  index: { control: 'indirect', observable: true },
  count: { control: 'indirect', observable: true },
  price: { control: 'indirect', observable: true },
  lever: { control: 'direct', observable: true },
  coef: { control: 'structural', observable: false },
};

export function domain(key, title, build) {
  const params = [];
  const add = (kind) => (name, label, unit, initial, min, max, description, deps = '', update = '') => {
    params.push({
      id: `${key}.${name}`,
      name,
      label,
      domain: key,
      kind,
      dataType: kind === 'count' ? 'integer' : 'number',
      unit,
      initial,
      min,
      max,
      description,
      dependencies: deps.split(/\s+/).filter(Boolean).map((d) => (d.includes('.') ? d : `${key}.${d}`)),
      update: update || (kind === 'coef' ? 'Fixed for the run; structural assumption.' : ''),
      ...KINDS[kind],
    });
  };
  build({
    stock: add('stock'), flow: add('flow'), rate: add('rate'), index: add('index'),
    count: add('count'), price: add('price'), lever: add('lever'), coef: add('coef'),
  });
  return { key, title, params };
}
