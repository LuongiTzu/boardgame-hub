/**
 * Extracted and adapted from majiayu000/werewolf-nakama, client/src/components/DeathEffect.tsx.
 * Upstream commit: f6a9fe706f3b0261cdbb66bcd3773782b5e78499.
 * Used with permission reported by the project owner. See vendor/werewolf-nakama/NOTICE.txt.
 * Changes: exports, motion/react m import, span elements for embedding inside buttons,
 * and shorter travel/time for SoulParticle to fit a name tile. Other animation keyframes retained.
 */
import { useMemo } from 'react';
import { m as motion } from 'motion/react';

interface SoulParticleProps {
  startX: number;
  startY: number;
  delay: number;
  color: string;
  size: 'small' | 'medium' | 'large';
}

function SoulParticle({ startX, startY, delay, color, size }: SoulParticleProps) {
  const sizeMap = { small: 4, medium: 8, large: 12 };
  const particleSize = sizeMap[size];

  // 随机方向和距离
  const angle = Math.random() * Math.PI * 2;
  const distance = 50 + Math.random() * 100;
  const endX = startX + Math.cos(angle) * distance;
  const endY = startY - distance * 0.8 - Math.random() * 50; // 主要向上飘

  return (
    <motion.span
      className="absolute rounded-full pointer-events-none"
      style={{
        width: particleSize,
        height: particleSize,
        backgroundColor: color,
        left: `${startX}%`,
        top: `${startY}%`,
        boxShadow: `0 0 ${particleSize}px ${color}`,
      }}
      initial={{ opacity: 0, scale: 0 }}
      animate={{
        x: [0, (endX - startX) * 0.45],
        y: [0, (endY - startY) * 0.45],
        opacity: [0, 1, 1, 0],
        scale: [0, 1.2, 0.8, 0],
      }}
      transition={{
        duration: 1.2 + Math.random() * 0.3,
        delay,
        ease: 'easeOut',
      }}
    />
  );
}

// ============================================================
// SoulParticles 组件 - 灵魂粒子群
// ============================================================
interface SoulParticlesProps {
  position: { x: number; y: number };
  color: string;
  count?: number;
}

export function SoulParticles({ position, color, count = 20 }: SoulParticlesProps) {
  const particles = useMemo(() => {
    return Array.from({ length: count }).map((_, i) => ({
      id: i,
      delay: Math.random() * 0.5,
      size: (['small', 'medium', 'large'] as const)[Math.floor(Math.random() * 3)],
    }));
  }, [count]);

  return (
    <span className="absolute inset-0 pointer-events-none overflow-hidden">
      {particles.map((particle) => (
        <SoulParticle
          key={particle.id}
          startX={position.x}
          startY={position.y}
          delay={particle.delay}
          color={color}
          size={particle.size}
        />
      ))}
    </span>
  );
}


interface BloodSplatterProps {
  position: { x: number; y: number };
}

export function BloodSplatter({ position }: BloodSplatterProps) {
  const splatters = useMemo(() => {
    return Array.from({ length: 12 }).map((_, i) => ({
      id: i,
      angle: Math.random() * Math.PI * 2,
      distance: 20 + Math.random() * 60,
      size: 5 + Math.random() * 15,
      delay: Math.random() * 0.3,
    }));
  }, []);

  return (
    <span className="absolute inset-0 pointer-events-none overflow-hidden">
      {splatters.map((splatter) => (
        <motion.span
          key={splatter.id}
          className="absolute rounded-full bg-red-600"
          style={{
            width: splatter.size,
            height: splatter.size,
            left: `${position.x}%`,
            top: `${position.y}%`,
            boxShadow: '0 0 4px rgba(220, 38, 38, 0.8)',
          }}
          initial={{ opacity: 0, scale: 0 }}
          animate={{
            x: Math.cos(splatter.angle) * splatter.distance,
            y: Math.sin(splatter.angle) * splatter.distance,
            opacity: [0, 0.8, 0.6, 0],
            scale: [0, 1, 1.2, 0],
          }}
          transition={{
            duration: 0.8,
            delay: splatter.delay,
            ease: 'easeOut',
          }}
        />
      ))}
    </span>
  );
}


interface PoisonMistProps {
  position: { x: number; y: number };
}

export function PoisonMist({ position }: PoisonMistProps) {
  return (
    <motion.span
      className="absolute pointer-events-none"
      style={{
        left: `${position.x}%`,
        top: `${position.y}%`,
        transform: 'translate(-50%, -50%)',
      }}
    >
      {/* 毒雾圆环 */}
      {Array.from({ length: 3 }).map((_, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full border-4 border-purple-500"
          style={{
            width: 20,
            height: 20,
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
          }}
          initial={{ opacity: 0, scale: 0 }}
          animate={{
            opacity: [0, 0.6, 0],
            scale: [0.5, 3, 4],
          }}
          transition={{
            duration: 1.5,
            delay: i * 0.3,
            ease: 'easeOut',
          }}
        />
      ))}

      {/* 毒气泡 */}
      {Array.from({ length: 8 }).map((_, i) => (
        <motion.span
          key={`bubble-${i}`}
          className="absolute text-lg"
          initial={{ opacity: 0, y: 0 }}
          animate={{
            opacity: [0, 1, 0],
            y: [-10, -50 - Math.random() * 30],
            x: (Math.random() - 0.5) * 40,
          }}
          transition={{
            duration: 1.2,
            delay: 0.1 + i * 0.1,
            ease: 'easeOut',
          }}
        >
          {i % 2 === 0 ? '☠️' : '💀'}
        </motion.span>
      ))}
    </motion.span>
  );
}


interface BulletImpactProps {
  position: { x: number; y: number };
  isAlphaWolf?: boolean;
}

export function BulletImpact({ position, isAlphaWolf }: BulletImpactProps) {
  const color = isAlphaWolf ? '#b91c1c' : '#f97316';
  const icon = isAlphaWolf ? '👹' : '🏹';

  return (
    <motion.span
      className="absolute pointer-events-none"
      style={{
        left: `${position.x}%`,
        top: `${position.y}%`,
        transform: 'translate(-50%, -50%)',
      }}
    >
      {/* 子弹轨迹 */}
      <motion.span
        className="absolute h-1 rounded-full"
        style={{
          width: 100,
          backgroundColor: color,
          left: -150,
          top: '50%',
          boxShadow: `0 0 10px ${color}`,
        }}
        initial={{ opacity: 0, scaleX: 0, x: 0 }}
        animate={{
          opacity: [0, 1, 0],
          scaleX: [0, 1, 0.5],
          x: [0, 100, 150],
        }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      />

      {/* 冲击点 */}
      <motion.span
        className="absolute text-4xl"
        initial={{ opacity: 0, scale: 0 }}
        animate={{
          opacity: [0, 1, 0],
          scale: [0, 1.5, 0],
        }}
        transition={{
          duration: 0.6,
          delay: 0.2,
          ease: 'easeOut',
        }}
      >
        {icon}
      </motion.span>

      {/* 碎片飞溅 */}
      {Array.from({ length: 10 }).map((_, i) => {
        const angle = (i / 10) * Math.PI - Math.PI / 2;
        const distance = 30 + Math.random() * 40;
        return (
          <motion.span
            key={i}
            className="absolute w-2 h-2 rounded-full"
            style={{
              backgroundColor: color,
              boxShadow: `0 0 4px ${color}`,
            }}
            initial={{ opacity: 0, scale: 0 }}
            animate={{
              x: Math.cos(angle) * distance,
              y: Math.sin(angle) * distance,
              opacity: [0, 1, 0],
              scale: [0, 1, 0],
            }}
            transition={{
              duration: 0.5,
              delay: 0.2 + i * 0.02,
              ease: 'easeOut',
            }}
          />
        );
      })}
    </motion.span>
  );
}
