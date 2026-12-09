import tseslint from 'typescript-eslint'
export default [{ ignores: ['dist/**', '.tools/**'] }, ...tseslint.configs.recommended]