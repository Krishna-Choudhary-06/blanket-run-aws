import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const region = (process.env.NEXT_PUBLIC_AWS_REGION ?? "ap-southeast-2").trim();
  const target = request.headers.get("x-amz-target") ?? "";
  const contentType =
    request.headers.get("content-type") ?? "application/x-amz-json-1.1";
  const body = await request.text();

  const upstream = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": contentType,
      ...(target ? { "X-Amz-Target": target } : {}),
    },
    body,
  });

  const text = await upstream.text();
  return new NextResponse(text, {
    status: upstream.status,
    headers: {
      "Content-Type":
        upstream.headers.get("content-type") ?? "application/x-amz-json-1.1",
    },
  });
}
