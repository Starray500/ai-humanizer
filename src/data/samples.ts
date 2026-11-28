import type { StyleId } from '../lib/prompts';

/** A made-up task prompt with typical AI tells (a dash, a banned word, commands, vivid words), for the Task prompt tool. */
export const PROMPT_SAMPLE = `URL: https://github.com/example/jobrunner
Commit: 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b
Title: Retry failed jobs without running finished ones again
Type: bugfix

The job runner treats a batch as all or nothing — a failure partway re-runs finished jobs or drops the rest. Reject a job that has no handler, in scheduled batches too. Ensure a job is marked done only once every step has finished; a retried step counts as one step. Temporary failures (timeouts, throttling, 429 and 503) keep the jobs they hit; any other error, including a failed item in a batch reply, fails them. Never run a finished job again.
`;

/* Typical AI-written texts, one per style, to try the app with one click. */
export const SAMPLES: Record<StyleId, string> = {
  report: `## Q3 Customer Support Review

In today's fast-paced business landscape, delivering exceptional customer support is more crucial than ever. This quarter, our team handled 12,480 tickets, representing a 14% increase compared to Q2. Furthermore, our average first response time improved from 6.2 hours to 3.9 hours, which is a testament to the team's dedication and hard work.

It is important to note that the introduction of the new help-desk tool played a pivotal role in streamlining our workflows. By leveraging automated routing, we were able to ensure that tickets reached the right specialists seamlessly. Moreover, customer satisfaction (CSAT) rose to 91%, up from 86% last quarter.

In conclusion, these results underscore the importance of investing in robust tools and fostering a culture of continuous improvement. Moving forward, we will continue to navigate the challenges ahead and elevate the customer experience.`,
  email: `Hi Daniel,

I hope this email finds you well. I wanted to reach out regarding the project timeline we discussed during our meeting on Tuesday. After careful consideration, our team has determined that we will need an additional two weeks to ensure the delivery of a comprehensive and high-quality final product.

Additionally, I wanted to inform you that the revised budget of $48,500 has been approved by our finance department. Please find the updated proposal attached for your review.

Please don't hesitate to reach out if you have any questions or concerns. I look forward to hearing from you and continuing our fruitful collaboration.

Best regards,
Jordan`,
  article: `Remote work has fundamentally transformed the way we approach productivity. In today's digital age, it's not just about where we work — it's about how we work. With 58% of employees now working remotely at least one day a week, companies must navigate the complexities of this new landscape.

One of the most significant benefits of remote work is the flexibility it offers. Employees can tailor their schedules to fit their lives, fostering a healthier work-life balance. Moreover, companies can tap into a diverse range of talent from across the globe, unlocking new possibilities for innovation and growth.

However, remote work is not without its challenges. Feelings of isolation, communication gaps, and blurred boundaries between work and home can take a toll on well-being. It is crucial for organizations to embrace tools and practices that foster connection and collaboration.

Ultimately, the future of work is a rich tapestry of in-person and remote experiences. By embracing this change, businesses can not only survive but also thrive in an ever-evolving world.`,
};
