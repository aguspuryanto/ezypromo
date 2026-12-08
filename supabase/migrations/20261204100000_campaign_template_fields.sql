-- EzyPromo 30: kolom kampanye untuk caption berformat template (docs/template.md)
alter table ezypromo.campaigns
  add column if not exists property_type text not null default 'tanah'
    check (property_type in ('tanah','kavling','rumah','ruko','gudang','apartemen','villa','komersial')),
  add column if not exists land_area_m2 numeric(14,2) check (land_area_m2 is null or land_area_m2 > 0),
  add column if not exists building_area_m2 numeric(14,2) check (building_area_m2 is null or building_area_m2 > 0),
  add column if not exists certificate text,          -- SHM, HGB, AJB, PETOK_D, PPJB, SHMSRS
  add column if not exists price_idr bigint check (price_idr is null or price_idr > 0),
  add column if not exists potentials text,           -- potensi pengembangan, satu per baris
  add column if not exists closing_text text,         -- kalimat penutup (opsional)
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists listing_label text,        -- contoh: Brighton – Tanah 15.000 m² Menganti
  add column if not exists listing_url text;

comment on column ezypromo.campaigns.highlights is 'Spesifikasi tambahan, satu per baris (format "Label: nilai")';
comment on column ezypromo.campaigns.description is 'Paragraf pembuka opsional; kosong = dibuat otomatis';
