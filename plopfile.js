/**
 * `pnpm new:module` scaffolds a CRUD module that follows the projects pattern
 * and registers it in src/container.ts. Then run `pnpm db:generate`.
 * @param {import('plop').NodePlopAPI} plop
 */
export default function (plop) {
  plop.setGenerator('module', {
    description: 'CRUD feature module (table, schema, repository, service, endpoints, test)',
    prompts: [
      { type: 'input', name: 'name', message: 'Entity name, singular (e.g. invoice):' },
      {
        type: 'input',
        name: 'plural',
        message: 'Plural (route and table name):',
        default: (answers) => `${answers.name}s`,
      },
    ],
    actions: [
      ...['table', 'schema', 'repository', 'service', 'module', 'http.test'].map((file) => ({
        type: 'add',
        path: `src/modules/{{kebabCase plural}}/{{kebabCase name}}.${file}.ts`,
        templateFile: `plop/templates/${file}.ts.hbs`,
      })),
      {
        type: 'modify',
        path: 'src/container.ts',
        pattern: /(\/\/ plop:imports)/,
        template:
          "import { {{camelCase plural}}Module } from './modules/{{kebabCase plural}}/{{kebabCase name}}.module';\n$1",
      },
      {
        type: 'modify',
        path: 'src/container.ts',
        pattern: /(\s*)(\/\/ plop:modules)/,
        template: '$1{{camelCase plural}}Module({ db, logger }),$1$2',
      },
    ],
  });
}
