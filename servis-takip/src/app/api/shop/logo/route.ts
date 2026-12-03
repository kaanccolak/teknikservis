import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { checkSubscription } from "@/lib/checkSubscription";
import { demoGuard } from "@/lib/demo-guard";
import { getShop } from "@/lib/getShop";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  const guard = await demoGuard();
  if (guard) return guard;

  const subCheck = await checkSubscription();
  if (subCheck) return subCheck.error;

  const shop = await getShop();
  if (!shop) {
    return NextResponse.json({ error: "Dükkan bilgisi alınamadı" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "Depolama yapılandırması eksik" },
      { status: 500 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Dosya seçin" }, { status: 400 });
  }

  const ext = EXT_BY_TYPE[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "Yalnızca PNG, JPEG veya WebP yükleyebilirsiniz" },
      { status: 400 },
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Logo en fazla 2 MB olabilir" },
      { status: 400 },
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const path = `${shop.id}-logo.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await admin.storage.from("logos").upload(path, bytes, {
    upsert: true,
    contentType: file.type,
  });

  if (uploadError) {
    console.error("Logo yükleme hatası:", uploadError);
    return NextResponse.json({ error: "Logo yüklenemedi" }, { status: 500 });
  }

  const stale = ["png", "jpg", "webp"]
    .filter((item) => item !== ext)
    .map((item) => `${shop.id}-logo.${item}`);
  if (stale.length > 0) {
    await admin.storage.from("logos").remove(stale);
  }

  const { data: pub } = admin.storage.from("logos").getPublicUrl(path);
  const logoUrl = `${pub.publicUrl}?v=${Date.now()}`;

  const patchRes = await fetch(new URL("/api/shop", request.url), {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: request.headers.get("cookie") ?? "",
    },
    body: JSON.stringify({ logoUrl }),
  });

  if (!patchRes.ok) {
    const data = (await patchRes.json().catch(() => ({}))) as { error?: string };
    return NextResponse.json(
      { error: data.error ?? "Logo kaydedilemedi" },
      { status: patchRes.status },
    );
  }

  return NextResponse.json({ logoUrl });
}

export async function DELETE(request: Request) {
  const guard = await demoGuard();
  if (guard) return guard;

  const subCheck = await checkSubscription();
  if (subCheck) return subCheck.error;

  const shop = await getShop();
  if (!shop) {
    return NextResponse.json({ error: "Dükkan bilgisi alınamadı" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "Depolama yapılandırması eksik" },
      { status: 500 },
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error: removeError } = await admin.storage.from("logos").remove([
    `${shop.id}-logo.png`,
    `${shop.id}-logo.jpg`,
    `${shop.id}-logo.webp`,
  ]);
  if (removeError) {
    console.error("Logo silme hatası:", removeError);
    return NextResponse.json({ error: "Logo silinemedi" }, { status: 500 });
  }

  const patchRes = await fetch(new URL("/api/shop", request.url), {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      cookie: request.headers.get("cookie") ?? "",
    },
    body: JSON.stringify({ logoUrl: null }),
  });

  if (!patchRes.ok) {
    const data = (await patchRes.json().catch(() => ({}))) as { error?: string };
    return NextResponse.json(
      { error: data.error ?? "Logo kaydı silinemedi" },
      { status: patchRes.status },
    );
  }

  return NextResponse.json({ logoUrl: null });
}
