<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import VideoThumbnail from './VideoThumbnail.vue';
import { useCardPreview } from './use-card-preview';
import ChannelBadge from './ChannelBadge.vue';
import ChannelAvatar from './ChannelAvatar.vue';
import type { BrowseItem } from '../shared/browse-data';
const props = defineProps<{ item: BrowseItem; selected: boolean; register: (id: string, node: HTMLAnchorElement | null) => void }>();
const emit = defineEmits<{ select: [id: string]; open: [id: string] }>();
const showAvatar = computed(() => !props.item.isPlaylist && !!(props.item.channel || props.item.channelAvatar));
const { source: previewSource, ready: previewReady, enter: previewEnter, stop: stopPreview, leave: previewLeave,
  loaded: previewLoaded, failed: previewFailed } = useCardPreview(() => props.item);
const cover = ref<InstanceType<typeof VideoThumbnail>>();
let press: Animation | undefined;
function open() {
  stopPreview();
  press?.cancel();
  if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    press = cover.value?.element?.animate([{ scale: '.97' }, { scale: '1' }], {
      duration: 120, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'ytg-card-press'
    });
  }
  emit('open', props.item.id);
}
onBeforeUnmount(() => press?.cancel());
</script>
<template>
  <a :ref="node => register(item.id, node as HTMLAnchorElement | null)" :href="item.href"
    :data-browse-id="item.id" :data-selected="selected" @focus="emit('select', item.id)"
    @pointerenter="previewEnter" @pointermove="previewEnter" @pointerleave="previewLeave"
    @click.prevent="open">
    <VideoThumbnail ref="cover" class="card-cover" :item="item">
      <template #preview>
        <img v-if="previewSource" class="card-video-preview" :class="{ ready: previewReady }" :src="previewSource"
          :alt="t('Video preview')" decoding="async" @load="previewLoaded" @error="previewFailed">
      </template>
      <slot name="cover-overlay" />
    </VideoThumbnail>
    <slot name="metadata">
      <div class="card-copy video-info" :class="{ 'has-channel-avatar': showAvatar }">
        <ChannelAvatar v-if="showAvatar" class="card-channel-avatar"
          :src="item.channelAvatar" :name="item.channel" />
        <div class="card-details">
          <strong class="video-title" :title="item.title">{{ item.title }}</strong>
          <div v-if="item.channel || item.viewCount || item.publishedTime" class="card-metadata-row">
            <span v-if="item.channel" class="channel card-channel" :title="item.channel">
              <span class="channel-name">{{ item.channel }}</span>
              <ChannelBadge :badge="item.channelBadge" />
            </span>
            <span v-if="item.viewCount || item.publishedTime" class="card-stats">
              <span v-if="item.viewCount" class="card-view-count">{{ item.viewCount }}</span><span v-if="item.viewCount && item.publishedTime" aria-hidden="true"> · </span><span v-if="item.publishedTime">{{ item.publishedTime }}</span>
            </span>
          </div>
        </div>
      </div>
    </slot>
  </a>
</template>
