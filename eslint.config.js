import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', 'design/**', 'data/**', 'apps/server/drizzle/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  // request.device and parentId are guaranteed by the access hook.
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off' } },
);
