const { roleAllows } = require('../../../middleware/permissions');

describe('roleAllows', () => {
  it('follows the default matrix', () => {
    expect(roleAllows('vet', 'clinicalCare')).toBe(true);
    expect(roleAllows('receptionist', 'clinicalCare')).toBe(false);
    expect(roleAllows('receptionist', 'billing')).toBe(true);
  });

  it("applies the clinic's exceptions", () => {
    const overrides = { receptionist: { clinicalCare: true }, assistant: { billing: false } };
    expect(roleAllows('receptionist', 'clinicalCare', overrides)).toBe(true);
    expect(roleAllows('assistant', 'billing', overrides)).toBe(false);
  });

  it('keeps every permission for the owner and the settings to the managers', () => {
    expect(roleAllows('owner', 'clinicalCare', { owner: { clinicalCare: false } })).toBe(true);
    expect(roleAllows('admin', 'manageTenant', { admin: { manageTenant: false } })).toBe(true);
    expect(roleAllows('vet', 'manageTenant', { vet: { manageTenant: true } })).toBe(false);
  });
});
