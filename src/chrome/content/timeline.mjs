/* *********************************************************************************************************************
 * This file is part of ThreadVis.
 * https://threadvis.github.io
 *
 * ThreadVis started as part of Alexander C. Hubmann-Haidvogel's Master's Thesis titled
 * "ThreadVis for Thunderbird: A Thread Visualisation Extension for the Mozilla Thunderbird Email Client"
 * at Graz University of Technology, Austria. An electronic version of the thesis is available online at
 * https://ftp.isds.tugraz.at/pub/theses/ahubmann.pdf
 *
 * Copyright (C) 2005, 2006, 2007 Alexander C. Hubmann
 * Copyright (C) 2007, 2008, 2009,
 *               2010, 2011, 2013, 2018, 2019,
 *               2020, 2021, 2022, 2023, 2024, 2025, 2026 Alexander C. Hubmann-Haidvogel
 *
 * ThreadVis is free software: you can redistribute it and/or modify it under the terms of the
 * GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License,
 * or (at your option) any later version.
 *
 * ThreadVis is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY;
 * without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 * See the GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License along with ThreadVis.
 * If not, see <http://www.gnu.org/licenses/>.
 *
 * Version: $Id$
 * *********************************************************************************************************************
 * Draw the timeline.
 **********************************************************************************************************************/

import { Preferences } from "./utils/preferences.mjs";
import { formatTimeDifference } from "./utils/date.mjs";

export class Timeline {

    /**
     * XUL/DOM document to draw in
     */
    #document;

    /**
     * XUL stack to draw timeline on
     */
    #stack;

    /**
     * current thread
     */
    #thread;

    /**
     * resize multiplicator
     */
    #resize;

    /**
     * top position of center of visualisation in px
     */
    #top;

    /**
     * function returning the top position of the lane of a container (view "branches below each other"),
     * null if all messages are on one line
     */
    #laneTop;

    /**
     * cache timing info for containers
     */
    #times = {};

    /**
     * Constructor for timeline class
     * 
     * @param {DOMDocument} document - The document to draw in
     * @param {XULStack} stack - The stack to draw the timeline on
     * @param {ThreadVis.Thread} thread - The current thread
     * @param {Number} resize - The resize parameter [0..1]
     * @param {Number} top - The top position of the timeline
     * @param {Function} laneTop - Container -> top position of its lane, null if all messages are on one line
     * @return A new timeline object
     */
    constructor(document, stack, thread, resize, top, laneTop = null) {
        Object.seal(this);
        this.#document = document;
        this.#stack = stack;
        this.#thread = thread;
        this.#resize = resize;
        this.#top = top;
        this.#laneTop = laneTop;
    }

    /**
     * Draw the timeline
     */
    draw() {
        if (this.#laneTop) {
            this.#drawLanes();
            return;
        }

        // start with second container
        const containers = this.#thread.containers;
        for (let i = 1; i < containers.length; i++) {
            // look at two adjacent containers
            const first = containers[i - 1];
            const second = containers[i];

            // don't calculate time if one of them does not have a message
            if (!first.message || !second.message) {
                continue;
            }

            const timeDifference = first.timeDifference;

            // get the formatted strings
            const formatted = formatTimeDifference(timeDifference);

            // draw the labels and tooltips
            this.#drawTime(first.id, first.x, second.x, this.#top, formatted.string, formatted.toolTip);
        }
    }

    /**
     * Draw the time differences per branch (view "branches below each other").
     * Every message shows the time since the message it replies to, on its own lane. Within a lane this is the
     * previous message, for the first message of a lane it is the message the branch starts from.
     */
    #drawLanes() {
        const containers = this.#thread.containers;

        // vertical connectors from a message down to a branch on a lower lane, they may cross other lanes
        const connectors = containers
            .filter((container) => container.parent)
            .map((container) => ({
                x: container.parent.x,
                from: this.#laneTop(container.parent),
                to: this.#laneTop(container)
            }));

        for (const container of containers) {
            const parent = container.parent;
            // don't calculate time if one of them does not have a message
            if (!parent?.message || !container.message) {
                continue;
            }

            // a reply can be dated before its parent if a clock is wrong, there is no useful time to show
            const timeDifference = container.date.getTime() - parent.date.getTime();
            if (timeDifference < 0) {
                continue;
            }

            // use the widest part that is not crossed by a connector, so that no line runs through the label
            const top = this.#laneTop(container);
            const edges = [
                parent.x,
                ...connectors
                    .filter(({ x, from, to }) => x > parent.x && x < container.x && from < top && to > top)
                    .map(({ x }) => x),
                container.x
            ].sort((a, b) => a - b);
            let left = edges[0];
            let right = edges[1];
            for (let i = 2; i < edges.length; i++) {
                if (edges[i] - edges[i - 1] > right - left) {
                    left = edges[i - 1];
                    right = edges[i];
                }
            }

            const formatted = formatTimeDifference(timeDifference);
            this.#drawTime(container.id, left, right, top, formatted.string, formatted.toolTip,
                this.#laneTop(parent) !== top);
        }
    }

    /**
     * Mark the labels that belong to the hovered reply path.
     * Only possible per branch, otherwise a label is not related to a single reply.
     *
     * @param {Set<String>} related - Ids of all related containers
     */
    setRelated(related) {
        if (!this.#laneTop) {
            return;
        }
        for (const [id, { wrapperElem }] of Object.entries(this.#times)) {
            wrapperElem.classList.toggle("tv-related", related.has(id));
        }
    }

    /**
     * Draw the label and the tooltip
     * 
     * @param {ThreadVis.Container.Id} containerId - The container to draw
     * @param {Number} left - The left position
     * @param {Number} right - The right position
     * @param {Number} top - The top position of the messages the label belongs to
     * @param {String} string - The string to display
     * @param {String} toolTip - The tooltip to add
     * @param {Boolean} branchStart - True if the label belongs to the first message of a lane
     */
    #drawTime(containerId, left, right, top, string, toolTip, branchStart = false) {
        const dotSize = Preferences.get(Preferences.VIS_DOTSIZE);
        const minArcHeight = Preferences.get(Preferences.VIS_ARC_MINHEIGHT);
        const fontSize = Preferences.get(Preferences.TIMELINE_FONTSIZE);

        // check to see if we already created the label and the tooltip
        let elem = null;
        let wrapperElem = null;
        if (this.#times[containerId]) {
            ({ elem, wrapperElem } = this.#times[containerId]);
        } else {
            elem = this.#document.createXULElement("description");
            elem.style.display = "inline-block";
            wrapperElem = this.#document.createElement("div");
            wrapperElem.classList.add("timeline", "wrapper");
            this.#times[containerId] = { elem, wrapperElem };

            // and add to stack only if we just created the element
            this.#stack.appendChild(wrapperElem);
            wrapperElem.appendChild(elem);

            // prevent mousedown event from bubbling to box object
            // prevent dragging of visualisation by clicking on message
            elem.addEventListener("mousedown", (event) => event.stopPropagation(), true);
        }

        // calculate position
        const posLeft = (left + dotSize / 2) * this.#resize;
        let posTop = (top - dotSize / 2 - fontSize) * this.#resize - 1;
        let availableHeight = minArcHeight * this.#resize;
        if (this.#laneTop) {
            // nothing is drawn below the label on its own lane, so it may also use the height of the dots
            availableHeight += dotSize * this.#resize;
            if (branchStart) {
                // the connector runs at the height of the messages, always stay above it
                posTop = Math.min(posTop, top * this.#resize - fontSize * 1.2 - 1);
            }
        }
        const posWidth = ((right - left - dotSize) * this.#resize);

        // set style
        elem.style.fontSize = `${fontSize}px`;
        wrapperElem.style.left = `${posLeft}px`;
        wrapperElem.style.top = `${posTop}px`;
        wrapperElem.style.width = `${posWidth}px`;

        elem.setAttribute("value", string);
        elem.setAttribute("tooltiptext", toolTip);

        // force-show wrapper elem to calculate size
        wrapperElem.style.display = "flex";

        if ((elem.clientWidth > wrapperElem.clientWidth) || (fontSize > availableHeight)) {
            wrapperElem.style.display = "none";
        } else {
            // not hidden, enough space. assign correct width to center text
            wrapperElem.style.display = "flex";
        }
    }

    /**
     * Re-Draw the timeline
     *
     * @param {ThreadVis.Thread} thread - The current thread
     * @param {Number} resize - The resize parameter
     * @param {Number} top - The top position
     * @param {Function} laneTop - Container -> top position of its lane, null if all messages are on one line
     */
    redraw(thread, resize, top, laneTop = null) {
        this.#thread = thread;
        this.#resize = resize;
        this.#top = top;
        this.#laneTop = laneTop;
        this.draw();
    }
}