/** Ожидаемые правила PR-4: часть единой матрицы EXPECTED_ACCESS в access.e2e-spec.ts. */
export const DOCUMENT_ACCESS = {
  'GET /contracts': 'contract.scope.read',
  'GET /contracts/:id': 'contract.scope.read',
  'POST /contracts': 'contract.write',
  'PATCH /contracts/:id': 'contract.write',
  'PUT /contracts/:id/number': 'contract.number.write',
  'POST /contracts/:id/sign': 'contract.sign',
  'GET /deals/:id/contracts': 'contract.read',
  'GET /contracts/:id/versions': 'contract.scope.read',
  'POST /contracts/:id/versions': 'contract.write',
  'GET /contract-versions/:id': 'contract.scope.read',
  'PUT /contract-versions/:id': 'contract.write',
  'POST /contract-versions/:id/submit': 'contract.write',
  'POST /contract-versions/:id/approvals': 'contract.approve',
  'GET /contract-versions/:id/approvals': 'contract.read',
} as const;
