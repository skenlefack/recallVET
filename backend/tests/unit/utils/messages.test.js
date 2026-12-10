const request = require('supertest');
const express = require('express');
const { toFrench, localizeMessages } = require('../../../utils/messages');

describe('toFrench', () => {
  it('translates known messages and those built with a value', () => {
    expect(toFrench('Not found')).toBe('Introuvable');
    expect(toFrench('Validation failed.')).toBe('Certains champs sont invalides.');
    expect(toFrench('Role not editable: owner')).toBe('Ce rôle ne peut pas être modifié : owner');
    expect(toFrench('animal_id est requis')).toBe('animal_id est requis');
    expect(toFrench('Something new')).toBe('Something new');
  });
});

describe('localizeMessages', () => {
  const app = express();
  app.use(localizeMessages);
  app.get('/', (req, res) => res.status(422).json({
    success: false, message: 'Validation failed.', errors: [{ field: 'name_fr', message: 'name_fr is required' }]
  }));

  it('answers French clients in French', async () => {
    const res = await request(app).get('/').set('Accept-Language', 'fr-FR,fr;q=0.9');
    expect(res.body.message).toBe('Certains champs sont invalides.');
    expect(res.body.errors[0].message).toBe('Le nom (français) est obligatoire');
  });

  it('leaves other languages in English', async () => {
    const res = await request(app).get('/').set('Accept-Language', 'en');
    expect(res.body.message).toBe('Validation failed.');
    const none = await request(app).get('/');
    expect(none.body.message).toBe('Validation failed.');
  });
});
