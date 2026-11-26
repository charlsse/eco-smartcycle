# Phase 1 decisions and open items

- Empty workspace inspected before scaffolding; no existing application files were present.
- npm workspaces connect React and contracts. Composer and the Python package retain their own dependency boundaries. No orchestration framework or router is needed for one diagnostic screen.
- Official Laravel 13 skeleton is adapted to an API-only application. Demo users, migrations, factories, Blade frontend, and duplicate Vite tooling are removed. The newly generated scaffold database is backed up under ignored `.tools/scaffold-database.sqlite`; the working SQLite file is empty. No resident data was present.
- Composer's `config.platform.php=8.3.0` keeps dependency resolution compatible with PHP 8.3. Tests run on portable PHP 8.5.12; PHP 8.3 execution itself was not tested. XAMPP PHP 8.2 is incompatible and was not modified.
- Node 24.15.0 supports the installed Vite 8 and Vitest 5. npm and Composer lockfiles are retained. Python runtime dependencies are empty; development package versions are recorded in `requirements-dev.lock`.
- The official skeleton's optional agent bootstrap suggested Boost. It was omitted in favor of the owner's instruction to avoid unnecessary dependencies, and local agent notes were adapted to this API-only project.
- The UI is a foundation diagnostic screen, not the production kiosk flow. Official Cembo seal, owner visual references, approved SmartCycle logo, Filipino localization, attract screen, and mechanism animation await their requested phase and approved assets.
- Device transport, firmware framework, sensors, deposit confirmation mechanism, scanner model, actual touchscreen resolution, points rate, central API URL, credentials, sync policy, and resident identity provider remain unconfirmed.

## Official compatibility references checked

- [Laravel 13 requirements](https://laravel.com/docs/13.x/deployment)
- [Laravel framework PHP requirement](https://github.com/laravel/framework/blob/13.x/composer.json)
- [Vite requirements](https://vite.dev/guide/)
- [Tailwind Vite integration](https://tailwindcss.com/docs/installation/using-vite)
- [Motion React installation](https://motion.dev/docs/react-installation)
- [Vitest guide](https://vitest.dev/guide/)
- [Official Windows PHP builds](https://www.php.net/downloads.php?os=windows)

Registry package engine constraints and Composer platform resolution were checked in addition to documentation. See the phase report for actual results.
