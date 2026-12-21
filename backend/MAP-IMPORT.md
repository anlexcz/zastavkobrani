# Initial map draft
Prepare manifest with prepare-map.py; unresolved geography blocks import. Run import-map.mjs once with PGPASSWORD. GPS disabled; categories provisional, bus number heuristics require audit against GTFS. Start API with MAP_DRAFT_PREVIEW=1 only locally to inspect /api/map. Default API exposes active map only. No publication or frontend switch yet.

## BE-04c – lokální databázový náhled
- Čtení mapy používá jeden read-only REPEATABLE READ snapshot a čtyři množinové dotazy po výběru verze. Timeout těžkých dotazů je na serveru 10 s; klientský 12 s. Při chybě nedojde k částečnému zobrazení mapy.
- Už existující indexy: source_lines_stop_idx(import_id,source_stop_id), capture_points_territory_idx, unikátní capture_point_versions(capture_point_id,map_version_id), territory_geo_area_idx(map_version_id,area_id), složené PK zdrojových snapshotů a kategorií. Žádné nové indexy bez skutečného EXPLAIN ANALYZE. Žádný reimport ani migrace není potřeba.
- GET /api/map zachovává UUID a přidává sourceStopId na každé PID stanoviště pro jednoznačné přemostění ID. GPS zůstává deaktivováno.
- Pro kontrolu klasifikace: `python src/audit-transport.py C:/Zastavkobrani/data/stops.json C:/cesta/PID_GTFS_2026-12-21.zip`. Výstup JSON obsahuje odchylky jednotlivých území, chybějící identity, náhradní dopravu zvlášť. Neprovádí automatické změny DB; ruční výjimky a časovou platnost je nutné zohlednit.
- Audit skutečného archivovaného GTFS 21. 12. (SHA-256 6ff402f30d42339b841b46922bb3ddca643a6b9131857baa042a11a23b6a5362, platnost 21.12.–3.1.): 860 routes, 717 autobusových, 49 záznamů neshodných s číselnou heuristikou v rámci **celého PID**. Není to počet pražských zastávek. Audit lokálního draftu je další krok.
- Kontrola lokálního API po restartu: `powershell -NoProfile -ExecutionPolicy Bypass -File backend/verify-map.ps1`. Změří tři odezvy a ověří unikátní ID, geometrii čtvrtí, přiřazení, kategorie a deaktivaci GPS. Pro existující draft očekáváme 96 čtvrtí a 1481 území. Opakované měření na skutečné DB a mobilní průchod UI jsou podmínky dokončení BE-04c.

### Oprava kategorií a diagnostika výkonu
- Lokální draft 21.12.: 96 čtvrtí, 1481 území, 3623 stanovišť, 1066 bez kategorie. Původní JS regulární výraz pro číslo linky obsahoval nadbytečné lomítko; importér opraven. Reimport by měnil UUID, proto jej neprovádět.
- Tři změřené časy serveru mapy 308,4 / 240,0 / 277,9 ms; celkové PowerShell odezvy 5542 / 5471 / 5428 ms. Kde se ztrácí zbývající čas, ověří curl zvlášť proti loopback API a Apache, s identity/gzip. `backend/diagnose-map.ps1`. Žádný nový index naslepo.
- `audit-transport.py` vyžaduje původní PID soubor odpovídající hashi mapového zdroje a originální PID GTFS ZIP. Výstup JSON nejprve zkontrolovat.
- `node src/apply-transport-audit.mjs <audit.json>` z backendu pouze připraví plán; `--apply` zapisuje jedinou transakcí jen do shodného draftu. Vynechá neúplné zdrojové shody a chráněné ruční klasifikace; existující kategorie nemaže, chybějící přidává jako gtfs_verified s důkazem hashů. Nepřepisuje identitu, GPS ani historii. Potřebuje DB konfiguraci z lokálního prostředí, nikdy nevkládat heslo do Git nebo chatu. Změny na aktuální DB dosud neprovedeny.
