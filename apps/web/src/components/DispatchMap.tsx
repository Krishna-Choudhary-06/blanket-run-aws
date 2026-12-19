"use client";

import { Activity, MapPin, Radio, Sparkles } from "lucide-react";
import { useMemo, useState, type MouseEvent } from "react";
import type {
  CollectionPoint,
  DonationBundle,
  ShelterWithNeeds,
} from "@/src/lib/api";

export interface MapCoord {
  x: number;
  y: number;
}

interface DispatchMapProps {
  points: CollectionPoint[];
  bundles: DonationBundle[];
  shelters: ShelterWithNeeds[];
  customCoords: Record<string, MapCoord>;
  pendingPin: MapCoord | null;
  onMapClickCreate: (prefill: {
    city: string;
    address: string;
    coord: MapCoord;
  }) => void;
}

const KNOWN_COORDS: Record<string, MapCoord> = {
  PT_SEED_001: { x: 250, y: 155 },
  PT_SEED_002: { x: 690, y: 205 },
  SH_SEED_001: { x: 185, y: 275 },
  SH_SEED_002: { x: 480, y: 120 },
  SH_SEED_003: { x: 760, y: 300 },
};

const ZONE_STREETS = [
  "Boring Canal Road",
  "Bailey Road",
  "MG Road",
  "Fraser Road",
  "Kankarbagh Main Road",
  "Ashok Rajpath",
  "Mithapur Crossing",
  "Exhibition Road",
];

function hashCoord(id: string, salt: number): MapCoord {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const ux = ((h >>> 0) % 720) + 120;
  const uy = (((h >>> 8) >>> 0) % 210) + 105;
  return { x: ux, y: uy };
}

function getZoneAddress(x: number, y: number): string {
  const col = Math.min(4, Math.max(1, Math.ceil((x / 960) * 4)));
  const row = String.fromCharCode(65 + Math.min(2, Math.floor((y / 380) * 3)));
  const streetIdx = Math.abs(Math.round(x + y)) % ZONE_STREETS.length;
  return `Sector ${row}-${col}, ${ZONE_STREETS[streetIdx]}, Patna`;
}

export function DispatchMap({
  points,
  bundles,
  shelters,
  customCoords,
  pendingPin,
  onMapClickCreate,
}: DispatchMapProps) {
  const [simulateFlow, setSimulateFlow] = useState(true);
  const [selectedNode, setSelectedNode] = useState<{
    kind: "POINT" | "SHELTER";
    id: string;
    title: string;
    subtitle: string;
    metric: string;
  } | null>(null);

  const bundleCountByPoint = useMemo(() => {
    const map = new Map<string, { bundles: number; items: number }>();
    for (const b of bundles) {
      const cur = map.get(b.pointId) ?? { bundles: 0, items: 0 };
      cur.bundles += 1;
      cur.items += b.quantity;
      map.set(b.pointId, cur);
    }
    return map;
  }, [bundles]);

  const pointNodes = useMemo(
    () =>
      points.map((pt) => {
        const coord =
          customCoords[pt.pointId] ??
          KNOWN_COORDS[pt.pointId] ??
          hashCoord(pt.pointId, 17);
        const stats = bundleCountByPoint.get(pt.pointId) ?? {
          bundles: 0,
          items: 0,
        };
        return { pt, coord, stats };
      }),
    [points, customCoords, bundleCountByPoint]
  );

  const shelterNodes = useMemo(
    () =>
      shelters.map((sh) => {
        const coord = KNOWN_COORDS[sh.shelterId] ?? hashCoord(sh.shelterId, 53);
        const req = sh.needs.reduce((a, n) => a + n.requiredQty, 0);
        const del = sh.needs.reduce((a, n) => a + n.deliveredQty, 0);
        const res = sh.needs.reduce((a, n) => a + n.reservedQty, 0);
        const pct = req > 0 ? Math.round(((del + res) / req) * 100) : 100;
        return { sh, coord, req, del, res, pct, isCritical: pct < 60 };
      }),
    [shelters]
  );

  const flowArcs = useMemo(() => {
    if (!simulateFlow || pointNodes.length === 0 || shelterNodes.length === 0) {
      return [];
    }
    const arcs: Array<{ id: string; d: string; active: boolean }> = [];
    pointNodes.forEach((pNode, idx) => {
      const target = shelterNodes[idx % shelterNodes.length];
      const mx = (pNode.coord.x + target.coord.x) / 2;
      const my = Math.min(pNode.coord.y, target.coord.y) - 36;
      arcs.push({
        id: `${pNode.pt.pointId}->${target.sh.shelterId}`,
        d: `M ${pNode.coord.x} ${pNode.coord.y} Q ${mx} ${my} ${target.coord.x} ${target.coord.y}`,
        active: pNode.stats.bundles > 0,
      });
    });
    return arcs;
  }, [simulateFlow, pointNodes, shelterNodes]);

  const handleSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 960);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 380);
    const clampedX = Math.max(48, Math.min(912, x));
    const clampedY = Math.max(70, Math.min(340, y));
    onMapClickCreate({
      city: "Patna",
      address: getZoneAddress(clampedX, clampedY),
      coord: { x: clampedX, y: clampedY },
    });
  };

  return (
    <section
      id="dispatch-map"
      className="bg-surface-elevated border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
    >
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald animate-pulse" />
            <h2 className="text-lg font-semibold text-on-surface">
              Live City Dispatch Map
            </h2>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-success border border-success-border text-on-success">
              SIMULATION
            </span>
          </div>
          <p className="text-[13px] text-on-surface-subtle mt-0.5">
            Click anywhere on the grid to drop a new Collection Point pin and
            pre-fill coordinates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex items-center gap-gutter-md text-xs text-on-surface-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald" />
              Collection Hub
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo" />
              Shelter
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber" />
              Critical Need
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSimulateFlow((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-medium transition-colors cursor-pointer ${
              simulateFlow
                ? "bg-claimed border-claimed-border text-on-claimed"
                : "bg-surface border-outline text-on-surface-muted hover:text-on-surface"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{simulateFlow ? "Flow Active" : "Show Flow"}</span>
          </button>
        </div>
      </header>

      <div className="relative rounded-md border border-outline bg-surface overflow-hidden">
        <svg
          viewBox="0 0 960 380"
          onClick={handleSvgClick}
          className="w-full h-[320px] sm:h-[360px] block cursor-crosshair select-none"
          role="img"
          aria-label="Interactive Patna winter logistics dispatch map"
        >
          <defs>
            <pattern
              id="dispatch-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1"
              />
            </pattern>
            <linearGradient id="river-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0f2942" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#163a5f" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#0f2942" stopOpacity="0.8" />
            </linearGradient>
          </defs>

          {/* Tactical Grid Background */}
          <rect width="960" height="380" fill="#0b1120" />
          <rect width="960" height="380" fill="url(#dispatch-grid)" />

          {/* Stylized Ganga River along North Edge */}
          <path
            d="M 0 38 Q 240 74 480 44 T 960 56 L 960 0 L 0 0 Z"
            fill="url(#river-grad)"
          />
          <path
            d="M 0 38 Q 240 74 480 44 T 960 56"
            fill="none"
            stroke="#38bdf8"
            strokeOpacity="0.3"
            strokeWidth="1.5"
          />
          <text
            x="44"
            y="26"
            fill="#7dd3fc"
            fillOpacity="0.55"
            fontSize="10"
            fontFamily="monospace"
          >
            RIVER GANGA • NORTH CORRIDOR
          </text>

          {/* Stylized Arterial Roads */}
          <path
            d="M 40 165 L 920 165"
            stroke="#24324b"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
          <path
            d="M 40 265 L 920 245"
            stroke="#24324b"
            strokeWidth="1.5"
          />
          <path
            d="M 320 65 L 360 365"
            stroke="#24324b"
            strokeWidth="1.5"
          />
          <path
            d="M 635 60 L 610 365"
            stroke="#24324b"
            strokeWidth="1.5"
          />

          {/* Simulated Dispatch Flow Arcs */}
          {flowArcs.map((arc) => (
            <path
              key={arc.id}
              d={arc.d}
              fill="none"
              stroke={arc.active ? "#34d399" : "#4f46e5"}
              strokeOpacity={arc.active ? 0.65 : 0.35}
              strokeWidth={arc.active ? 2 : 1.5}
              strokeDasharray="6 6"
            >
              <animate
                attributeName="stroke-dashoffset"
                from="24"
                to="0"
                dur="1.6s"
                repeatCount="indefinite"
              />
            </path>
          ))}

          {/* Shelter Nodes */}
          {shelterNodes.map(({ sh, coord, pct, isCritical }) => (
            <g
              key={sh.shelterId}
              transform={`translate(${coord.x}, ${coord.y})`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedNode({
                  kind: "SHELTER",
                  id: sh.shelterId,
                  title: sh.name,
                  subtitle: `${sh.city} • ${sh.address}`,
                  metric: `${pct}% covered (${isCritical ? "CRITICAL" : "ON TRACK"})`,
                });
              }}
              className="cursor-pointer"
            >
              <rect
                x="-11"
                y="-11"
                width="22"
                height="22"
                rx="5"
                fill={isCritical ? "#451a03" : "#1e1b4b"}
                stroke={isCritical ? "#f59e0b" : "#818cf8"}
                strokeWidth="2"
              />
              <circle
                cx="0"
                cy="0"
                r="3.5"
                fill={isCritical ? "#f59e0b" : "#818cf8"}
              />
              <text
                x="0"
                y="24"
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="10"
                fontFamily="monospace"
              >
                {sh.shelterId}
              </text>
            </g>
          ))}

          {/* Collection Point Nodes */}
          {pointNodes.map(({ pt, coord, stats }) => (
            <g
              key={pt.pointId}
              transform={`translate(${coord.x}, ${coord.y})`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedNode({
                  kind: "POINT",
                  id: pt.pointId,
                  title: pt.name,
                  subtitle: `${pt.city} • ${pt.address}`,
                  metric: `${stats.bundles} bundles (${stats.items} items)`,
                });
              }}
              className="cursor-pointer"
            >
              <circle
                cx="0"
                cy="0"
                r="16"
                fill="#34d399"
                fillOpacity="0.16"
              >
                <animate
                  attributeName="r"
                  values="12;20;12"
                  dur="2.8s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="fill-opacity"
                  values="0.22;0.04;0.22"
                  dur="2.8s"
                  repeatCount="indefinite"
                />
              </circle>
              <circle
                cx="0"
                cy="0"
                r="9"
                fill="#064e3b"
                stroke="#34d399"
                strokeWidth="2.2"
              />
              <circle cx="0" cy="0" r="3" fill="#34d399" />
              <text
                x="0"
                y="-15"
                textAnchor="middle"
                fill="#a7f3d0"
                fontSize="10"
                fontFamily="monospace"
              >
                {pt.pointId} ({stats.bundles})
              </text>
            </g>
          ))}

          {/* Pending Pin Preview while Modal is Open */}
          {pendingPin && (
            <g transform={`translate(${pendingPin.x}, ${pendingPin.y})`}>
              <circle
                cx="0"
                cy="0"
                r="18"
                fill="#f59e0b"
                fillOpacity="0.25"
              />
              <circle
                cx="0"
                cy="0"
                r="8"
                fill="#f59e0b"
                stroke="#fef3c7"
                strokeWidth="2"
              />
              <text
                x="0"
                y="-16"
                textAnchor="middle"
                fill="#fde68a"
                fontSize="10"
                fontFamily="monospace"
              >
                NEW HUB
              </text>
            </g>
          )}
        </svg>

        {/* Bottom-Left Interactive HUD */}
        <div className="px-gutter-lg py-gutter-sm border-t border-outline bg-surface-elevated/90 flex flex-wrap items-center justify-between gap-2 text-xs">
          {selectedNode ? (
            <div className="flex flex-wrap items-center gap-2 text-on-surface">
              <MapPin className="w-3.5 h-3.5 text-emerald shrink-0" />
              <span className="font-mono text-on-surface-subtle">
                {selectedNode.id}
              </span>
              <span className="font-semibold">{selectedNode.title}</span>
              <span className="text-on-surface-muted">
                — {selectedNode.subtitle}
              </span>
              <span className="font-mono px-2 py-0.5 rounded bg-surface border border-outline text-on-success">
                {selectedNode.metric}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-on-surface-subtle">
              <Sparkles className="w-3.5 h-3.5 text-amber" />
              <span>
                Tip: Click anywhere on the map to create a Collection Point at
                that sector, or click a pin to inspect stock.
              </span>
            </div>
          )}
          <span className="font-mono text-[11px] text-on-surface-subtle tabular-nums">
            {pointNodes.length} hubs • {shelterNodes.length} shelters
          </span>
        </div>
      </div>
    </section>
  );
}
