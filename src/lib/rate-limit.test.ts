import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/rate-limit";

const ip = (headers: Record<string, string>) => clientIp(new Request("https://ordenfi.xyz/api", { headers }));

describe("clientIp", () => {
  it("tells visitors behind the same Cloudflare server apart", () => {
    const edge = "172.68.10.20";
    expect(ip({ "x-vercel-forwarded-for": edge, "cf-connecting-ip": "198.51.100.1" })).toBe("198.51.100.1");
    expect(ip({ "x-vercel-forwarded-for": edge, "cf-connecting-ip": "198.51.100.2" })).toBe("198.51.100.2");
    expect(ip({ "x-vercel-forwarded-for": "2606:4700::1", "cf-connecting-ip": "198.51.100.3" })).toBe("198.51.100.3");
  });

  it("ignores a made-up Cloudflare header sent straight to Vercel", () => {
    expect(ip({ "x-vercel-forwarded-for": "203.0.113.9", "cf-connecting-ip": "198.51.100.1" })).toBe("203.0.113.9");
    expect(ip({ "x-vercel-forwarded-for": "2001:db8::1", "cf-connecting-ip": "198.51.100.1" })).toBe("2001:db8:0:0::/64");
  });

  it("falls back to the connection when Cloudflare sends no usable address", () => {
    expect(ip({ "x-vercel-forwarded-for": "172.68.10.20" })).toBe("172.68.10.20");
    expect(ip({ "x-vercel-forwarded-for": "172.68.10.20", "cf-connecting-ip": "nonsense" })).toBe("172.68.10.20");
  });

  it("counts one IPv6 network as one visitor", () => {
    const edge = { "x-vercel-forwarded-for": "172.68.10.20" };
    const one = ip({ ...edge, "cf-connecting-ip": "2001:db8:1:2::1" });
    expect(one).toBe("2001:db8:1:2::/64");
    expect(ip({ ...edge, "cf-connecting-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" })).toBe(one);
    expect(ip({ ...edge, "cf-connecting-ip": "2001:db8:1:3::1" })).not.toBe(one);
    expect(ip({ ...edge, "cf-connecting-ip": "::ffff:198.51.100.1" })).toBe("198.51.100.1");
  });

  it("still works without Vercel or Cloudflare", () => {
    expect(ip({ "x-real-ip": "198.51.100.4" })).toBe("198.51.100.4");
    expect(ip({ "x-forwarded-for": "198.51.100.5, 198.51.100.6" })).toBe("198.51.100.6");
    expect(ip({})).toBe("unknown");
  });
});
